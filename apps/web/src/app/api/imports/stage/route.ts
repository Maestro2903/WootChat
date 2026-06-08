import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@outreach/core/src/config/supabase";

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    entityType: "people" | "company";
    fileName: string;
    rows: string[][];
    columnMappings: Record<string, string>;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { entityType, fileName, rows, columnMappings } = body;

  if (entityType !== "people" && entityType !== "company") {
    return NextResponse.json({ error: "Invalid entityType" }, { status: 400 });
  }
  if (!fileName || !Array.isArray(rows) || !columnMappings) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin()!;

  try {
    // 1. Create the import tracker entry
    const importTable = entityType === "people" ? "people_imports" : "company_imports";
    const { data: newImport, error: importErr } = await supabase
      .from(importTable)
      .insert({
        owner_id: userId,
        file_name: fileName,
        status: "processing",
        total_rows: rows.length,
        processed_rows: 0,
        successful_rows: 0,
        failed_rows: 0,
      })
      .select("id")
      .single();

    if (importErr) throw importErr;
    const importId = newImport.id;

    // 2. Prepare raw row payloads based on column mappings
    const rowTable = entityType === "people" ? "people_import_rows" : "company_import_rows";

    // Batch insert rows in chunks of 100
    const chunkSize = 100;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const rowsPayload = chunk.map((csvRow) => {
        const rowObj: Record<string, string> = {};
        csvRow.forEach((val, idx) => {
          const mappedField = columnMappings[idx];
          if (mappedField) {
            rowObj[mappedField] = val;
          }
        });
        return {
          import_id: importId,
          owner_id: userId,
          row_data: rowObj,
          status: "pending",
        };
      });

      const { error: rowsErr } = await supabase.from(rowTable).insert(rowsPayload);
      if (rowsErr) throw rowsErr;
    }

    return NextResponse.json({ success: true, importId });
  } catch (err: any) {
    console.error("[POST /api/imports/stage]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
