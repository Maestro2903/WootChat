import { getSupabaseAdmin } from "./config/supabase";
import { toCamelCase, toSnakeCase } from "./utils/dbMapping";

export async function getPeopleLists(ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  const { data: lists, error } = await supabase
    .from("people_lists")
    .select("*")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });

  if (error) throw error;

  // Get member counts
  const listsWithCounts = await Promise.all(
    (lists || []).map(async (list: any) => {
      const { count, error: countError } = await supabase
        .from("people_list_members")
        .select("*", { count: "exact", head: true })
        .eq("list_id", list.id);
      
      if (countError) throw countError;
      return { ...list, member_count: count || 0, type: "people" };
    })
  );

  return toCamelCase(listsWithCounts);
}

export async function getCompanyLists(ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  const { data: lists, error } = await supabase
    .from("company_lists")
    .select("*")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });

  if (error) throw error;

  // Get member counts
  const listsWithCounts = await Promise.all(
    (lists || []).map(async (list: any) => {
      const { count, error: countError } = await supabase
        .from("company_list_members")
        .select("*", { count: "exact", head: true })
        .eq("list_id", list.id);
      
      if (countError) throw countError;
      return { ...list, member_count: count || 0, type: "company" };
    })
  );

  return toCamelCase(listsWithCounts);
}

export async function createPeopleList(ownerId: string, name: string) {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("people_lists")
    .insert(toSnakeCase({ ownerId, name }))
    .select()
    .single();

  if (error) throw error;
  return toCamelCase({ ...data, type: "people", memberCount: 0 });
}

export async function createCompanyList(ownerId: string, name: string) {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("company_lists")
    .insert(toSnakeCase({ ownerId, name }))
    .select()
    .single();

  if (error) throw error;
  return toCamelCase({ ...data, type: "company", memberCount: 0 });
}

export async function deletePeopleList(id: string, ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  const { error } = await supabase
    .from("people_lists")
    .delete()
    .eq("id", id)
    .eq("owner_id", ownerId);

  if (error) throw error;
  return { success: true };
}

export async function deleteCompanyList(id: string, ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  const { error } = await supabase
    .from("company_lists")
    .delete()
    .eq("id", id)
    .eq("owner_id", ownerId);

  if (error) throw error;
  return { success: true };
}

export async function testSegment(
  ownerId: string,
  params: { industry?: string; size?: string }
) {
  const supabase = getSupabaseAdmin()!;
  let query = supabase
    .from("companies")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId);

  if (params.industry?.trim()) {
    query = query.ilike("industry", `%${params.industry.trim()}%`);
  }
  if (params.size?.trim()) {
    query = query.eq("company_size", params.size.trim());
  }

  const { count, error } = await query;
  if (error) throw error;

  return { count: count || 0 };
}
