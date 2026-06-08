/**
 * GET  /api/imports/history — combined import history (people_imports + company_imports)
 * DELETE /api/imports/history — delete one or all import records
 *   Body: { importId?: string; importType?: "people" | "company" }  → deletes one record
 *   Body: {}  → clears all records
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import {
  getImportHistory,
  deleteImportRecord,
  clearAllImportHistory,
} from "@outreach/core/src/importsService";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getImportHistory(userId);
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error("[GET /api/imports/history]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { importId, importType } = body as {
      importId?: string;
      importType?: "people" | "company";
    };

    if (importId && importType) {
      // Delete a single record
      await deleteImportRecord(userId, importId, importType);
    } else {
      // Clear all history
      await clearAllImportHistory(userId);
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[DELETE /api/imports/history]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
