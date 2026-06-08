import { getSupabaseAdmin } from "./config/supabase";
import { toCamelCase, toSnakeCase } from "./utils/dbMapping";

export async function getCompanies(
  ownerId: string,
  params?: {
    search?: string;
    sizeFilter?: string;
    industryFilter?: string;
    page?: number;
    limit?: number;
    listId?: string;
  }
) {
  const supabase = getSupabaseAdmin()!;
  const page = Math.max(1, params?.page || 1);
  const limit = Math.min(200, params?.limit || 50);
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let selectStr = "*";
  if (params?.listId) {
    selectStr = "*, company_list_members!inner(list_id)";
  }

  let query = supabase
    .from("companies")
    .select(selectStr, { count: "exact" })
    .eq("owner_id", ownerId);

  if (params?.listId) {
    query = query.eq("company_list_members.list_id", params.listId);
  }

  if (params?.search) {
    query = query.ilike("name", `%${params.search}%`);
  }
  if (params?.sizeFilter) {
    query = query.eq("company_size", params.sizeFilter);
  }
  if (params?.industryFilter) {
    query = query.ilike("industry", `%${params.industryFilter}%`);
  }

  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw error;

  return {
    data: toCamelCase(data || []),
    total: count || 0,
    page,
    totalPages: count ? Math.ceil(count / limit) : 1,
  };
}

export async function getCompany(id: string, ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("companies")
    .select("*")
    .eq("id", id)
    .eq("owner_id", ownerId)
    .single();

  if (error && error.code !== "PGRST116") throw error;
  return data ? toCamelCase(data) : null;
}

export async function createCompany(ownerId: string, data: any) {
  const supabase = getSupabaseAdmin()!;
  const { data: result, error } = await supabase
    .from("companies")
    .insert(
      toSnakeCase({
        ...data,
        ownerId,
      })
    )
    .select()
    .single();

  if (error) throw error;
  return toCamelCase(result);
}

export async function deleteCompanies(ids: string[], ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  const { error, count } = await supabase
    .from("companies")
    .delete({ count: "exact" })
    .in("id", ids)
    .eq("owner_id", ownerId);

  if (error) throw error;
  return { deleted: count || 0 };
}

export async function getIndustries(ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("companies")
    .select("industry")
    .eq("owner_id", ownerId)
    .not("industry", "is", null);

  if (error) throw error;

  const distinct = Array.from(
    new Set((data || []).map((row: any) => row.industry.trim()))
  ).sort();

  return distinct;
}
