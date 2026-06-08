import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@outreach/core/src/config/supabase";

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    rows: Record<string, string>[];
    entityType: "people" | "company";
    rules: {
      verifyPhoneFormat: boolean;
      removeDuplicates: boolean;
      skipMissingPhone: boolean;
      storeEmail: boolean;
    };
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { rows, entityType, rules } = body;

  if (!Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json({ error: "No rows provided" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin()!;

  const phoneRegex = /^\+?[1-9]\d{6,14}$/;

  let validCount = rows.length;
  let duplicateCount = 0;
  let missingPhoneCount = 0;
  let invalidFormatCount = 0;

  // Count missing phones
  const rowsWithPhone = rows.filter((r) => {
    const phone = (r.phone || "").trim();
    return phone.length > 0;
  });
  missingPhoneCount = rows.length - rowsWithPhone.length;

  // Validate phone format
  if (rules.verifyPhoneFormat) {
    const badFormatRows = rowsWithPhone.filter((r) => {
      const cleaned = r.phone.replace(/[\s\-\(\)]/g, "");
      return !phoneRegex.test(cleaned);
    });
    invalidFormatCount = badFormatRows.length;
  }

  // Check duplicates against DB
  if (rules.removeDuplicates) {
    const phones = rowsWithPhone
      .map((r) => r.phone?.trim())
      .filter(Boolean);

    if (phones.length > 0) {
      const table =
        entityType === "people" ? "people_contacts" : "company_contacts";
      const phoneField = "phone";

      const { data: existingRows } = await supabase
        .from(table)
        .select(phoneField)
        .eq("owner_id", userId)
        .in(phoneField, phones);

      duplicateCount = existingRows?.length ?? 0;
    }
  }

  // Effective valid count based on rules
  if (rules.skipMissingPhone) {
    validCount = validCount - missingPhoneCount;
  }
  if (rules.removeDuplicates) {
    validCount = Math.max(0, validCount - duplicateCount);
  }
  if (rules.verifyPhoneFormat) {
    validCount = Math.max(0, validCount - invalidFormatCount);
  }

  return NextResponse.json({
    success: true,
    data: {
      total: rows.length,
      valid: validCount,
      duplicates: duplicateCount,
      missingPhone: missingPhoneCount,
      invalidFormat: invalidFormatCount,
    },
  });
}
