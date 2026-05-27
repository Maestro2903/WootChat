import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";

const PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

type Params = { params: Promise<{ campaignId: string }> };

export async function POST(request: Request, { params }: Params) {
  const { campaignId } = await params;
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const user = { id: userId };
  const supabase = await getClerkSupabaseClient();
  const authError = null;

  if (authError || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Verify campaign ownership
  const { data: campaign } = await supabase
    .from("campaigns")
    .select("id")
    .eq("id", campaignId)
    .eq("owner_id", user.id)
    .single();

  if (!campaign) {
    return Response.json({ error: "Campaign not found" }, { status: 404 });
  }

  // Parse multipart form
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json({ error: "Failed to parse form data" }, { status: 400 });
  }

  const csvFile = formData.get("csv") as File | null;
  if (!csvFile) {
    return Response.json({ error: "No CSV file provided (field name: csv)" }, { status: 400 });
  }

  const csvText = await csvFile.text();
  const { valid, invalid } = parseCSV(csvText);

  if (valid.length === 0) {
    return Response.json({ error: "No valid leads found in CSV" }, { status: 400 });
  }

  // Fetch existing phone numbers for deduplication
  const { data: existingPhones } = await supabase
    .from("leads")
    .select("phone_number")
    .eq("campaign_id", campaignId);

  const existingSet = new Set((existingPhones ?? []).map((l) => l.phone_number));
  const newLeads = valid.filter((l) => !existingSet.has(l.phoneNumber));
  const skipped = valid.length - newLeads.length;

  if (newLeads.length > 0) {
    const { error: insertError } = await supabase.from("leads").insert(
      newLeads.map((lead) => ({
        campaign_id: campaignId,
        owner_id: user.id,
        business_name: lead.businessName || null,
        phone_number: lead.phoneNumber,
        status: "pending",
        variables: lead.variables,
      }))
    );

    if (insertError) {
      return Response.json({ error: insertError.message }, { status: 500 });
    }
  }

  return Response.json({
    success: true,
    data: {
      inserted: newLeads.length,
      skipped,
      invalid,
    },
  });
}

// ── Lightweight CSV parser ────────────────────────────────────────────────────

function parseCSV(text: string): {
  valid: { businessName: string; phoneNumber: string; variables: Record<string, string> }[];
  invalid: { row: number; reason: string }[];
} {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { valid: [], invalid: [] };

  const headers = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const businessNameIdx = headers.indexOf("business_name");
  const phoneIdx = headers.indexOf("phone_number");

  if (phoneIdx === -1) {
    return { valid: [], invalid: [{ row: 0, reason: "Missing required column: phone_number" }] };
  }

  const valid: { businessName: string; phoneNumber: string; variables: Record<string, string> }[] = [];
  const invalid: { row: number; reason: string }[] = [];
  const seenPhones = new Set<string>();

  for (let i = 1; i < lines.length; i++) {
    const rowNum = i;
    const cols = splitCsvLine(lines[i]);
    const businessName = businessNameIdx !== -1 ? (cols[businessNameIdx] ?? "").trim() : "";
    const rawPhone = (cols[phoneIdx] ?? "").trim();
    const phoneNumber = normalizePhone(rawPhone);

    if (!phoneNumber) {
      invalid.push({ row: rowNum, reason: "Missing phone_number" });
      continue;
    }
    if (!PHONE_REGEX.test(phoneNumber)) {
      invalid.push({ row: rowNum, reason: `Invalid phone format: ${phoneNumber}` });
      continue;
    }
    if (seenPhones.has(phoneNumber)) {
      continue; // skip intra-CSV duplicates silently
    }

    // Capture extra columns
    const variables: Record<string, string> = {};
    for (let j = 0; j < cols.length; j++) {
      if (j !== businessNameIdx && j !== phoneIdx && headers[j]) {
        variables[headers[j]] = (cols[j] ?? "").trim();
      }
    }

    seenPhones.add(phoneNumber);
    valid.push({ businessName, phoneNumber, variables });
  }

  return { valid, invalid };
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/[\s\-\(\)]/g, "");
  if (!cleaned) return "";
  return cleaned.startsWith("+") ? cleaned : "+" + cleaned;
}
