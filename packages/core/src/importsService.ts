import { getSupabaseAdmin } from "./config/supabase";
import { toCamelCase } from "./utils/dbMapping";

export async function getImportHistory(ownerId: string) {
  const supabase = getSupabaseAdmin()!;

  const { data: peopleImps, error: peopleErr } = await supabase
    .from("people_imports")
    .select("*")
    .eq("owner_id", ownerId);

  if (peopleErr) throw peopleErr;

  const { data: companyImps, error: companyErr } = await supabase
    .from("company_imports")
    .select("*")
    .eq("owner_id", ownerId);

  if (companyErr) throw companyErr;

  const combined = [
    ...(peopleImps || []).map((i: any) => ({ ...i, type: "people" })),
    ...(companyImps || []).map((i: any) => ({ ...i, type: "company" })),
  ].sort(
    (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  return toCamelCase(combined);
}

export async function deleteImportRecord(
  ownerId: string,
  importId: string,
  importType: "people" | "company"
) {
  const supabase = getSupabaseAdmin()!;
  const table = importType === "people" ? "people_imports" : "company_imports";

  const { error } = await supabase
    .from(table)
    .delete()
    .eq("id", importId)
    .eq("owner_id", ownerId);

  if (error) throw error;
}

export async function clearAllImportHistory(ownerId: string) {
  const supabase = getSupabaseAdmin()!;

  const [{ error: e1 }, { error: e2 }] = await Promise.all([
    supabase.from("people_imports").delete().eq("owner_id", ownerId),
    supabase.from("company_imports").delete().eq("owner_id", ownerId),
  ]);

  if (e1) throw e1;
  if (e2) throw e2;
}

export async function getWizardMetadata(
  ownerId: string,
  entityType: "people" | "company"
) {
  const supabase = getSupabaseAdmin()!;

  // Fetch Campaigns
  const { data: campaigns, error: campErr } = await supabase
    .from("campaigns")
    .select("id, name")
    .eq("owner_id", ownerId);

  if (campErr) throw campErr;

  // Fetch Lists
  const listTable = entityType === "people" ? "people_lists" : "company_lists";
  const { data: lists, error: listErr } = await supabase
    .from(listTable)
    .select("id, name")
    .eq("owner_id", ownerId);

  if (listErr) throw listErr;

  return {
    campaigns: toCamelCase(campaigns || []),
    lists: toCamelCase(lists || []),
  };
}
