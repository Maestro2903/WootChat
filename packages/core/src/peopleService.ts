import { getSupabaseAdmin } from "./config/supabase";
import { toCamelCase, toSnakeCase } from "./utils/dbMapping";

export async function getPeople(
  ownerId: string,
  params?: {
    search?: string;
    companyId?: string;
    tag?: string;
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

  // Let's perform a count and fetch
  let countQuery = supabase
    .from("people")
    .select(params?.listId ? "id, people_list_members!inner(list_id)" : "id", { count: "exact", head: true })
    .eq("owner_id", ownerId);

  if (params?.listId) {
    countQuery = countQuery.eq("people_list_members.list_id", params.listId);
  }
  if (params?.search) {
    countQuery = countQuery.or(
      `first_name.ilike.%${params.search}%,last_name.ilike.%${params.search}%,email.ilike.%${params.search}%,phone.ilike.%${params.search}%`
    );
  }
  if (params?.companyId && params.companyId !== "all") {
    countQuery = countQuery.eq("company_id", params.companyId);
  }

  const { count, error: countErr } = await countQuery;
  if (countErr) throw countErr;

  let selectStr = `
    *,
    company:companies(id, name),
    tags:people_tags(tag),
    leads:leads(id, campaign_id, status, campaign:campaigns(name))
  `;
  if (params?.listId) {
    selectStr += `, people_list_members!inner(list_id)`;
  }

  let query = supabase
    .from("people")
    .select(selectStr)
    .eq("owner_id", ownerId);

  if (params?.listId) {
    query = query.eq("people_list_members.list_id", params.listId);
  }
  if (params?.search) {
    query = query.or(
      `first_name.ilike.%${params.search}%,last_name.ilike.%${params.search}%,email.ilike.%${params.search}%,phone.ilike.%${params.search}%`
    );
  }
  if (params?.companyId && params.companyId !== "all") {
    query = query.eq("company_id", params.companyId);
  }

  const { data, error } = await query
    .order("created_at", { ascending: false });

  if (error) throw error;

  let filteredData = (data || []) as any[];

  // Filter by tag in memory if provided
  if (params?.tag && params.tag !== "all") {
    filteredData = filteredData.filter((p: any) =>
      p.tags?.some((t: any) => t.tag === params.tag)
    );
  }

  const total = filteredData.length;
  const paginatedData = filteredData.slice(from, to + 1);

  return {
    data: toCamelCase(paginatedData),
    total,
    page,
    totalPages: Math.ceil(total / limit) || 1,
  };
}

export async function getPerson(ownerId: string, id: string) {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("people")
    .select(`
      *,
      company:companies(id, name),
      tags:people_tags(tag),
      leads:leads(id, campaign_id, status, campaign:campaigns(name))
    `)
    .eq("id", id)
    .eq("owner_id", ownerId)
    .single();

  if (error && error.code !== "PGRST116") throw error;
  return data ? toCamelCase(data) : null;
}

export async function createPerson(ownerId: string, data: any) {
  const supabase = getSupabaseAdmin()!;

  const {
    firstName,
    lastName,
    email,
    phone,
    jobTitle,
    companyId,
    tags,
    linkedinUrl,
    website,
    city,
    state,
    country,
  } = data;

  const fullName = `${(firstName || "").trim()} ${(lastName || "").trim()}`.trim() || null;

  const { data: newPerson, error: personErr } = await supabase
    .from("people")
    .insert(
      toSnakeCase({
        ownerId,
        firstName: firstName || null,
        lastName: lastName || null,
        fullName,
        email: email || null,
        phone: phone || null,
        jobTitle: jobTitle || null,
        companyId: companyId || null,
        linkedinUrl: linkedinUrl || null,
        website: website || null,
        city: city || null,
        state: state || null,
        country: country || null,
      })
    )
    .select("id")
    .single();

  if (personErr) throw personErr;

  // Handle tags
  if (Array.isArray(tags) && tags.length > 0) {
    const tagsPayload = tags.map((t: string) => ({
      owner_id: ownerId,
      people_id: newPerson.id,
      tag: t.trim(),
    }));

    const { error: tagsErr } = await supabase.from("people_tags").insert(tagsPayload);
    if (tagsErr) throw tagsErr;
  }

  return getPerson(ownerId, newPerson.id);
}

export async function updatePerson(ownerId: string, id: string, data: any) {
  const supabase = getSupabaseAdmin()!;

  const {
    firstName,
    lastName,
    email,
    phone,
    jobTitle,
    companyId,
    tags,
    linkedinUrl,
    website,
    city,
    state,
    country,
  } = data;

  const fullName =
    firstName !== undefined || lastName !== undefined
      ? `${(firstName || "").trim()} ${(lastName || "").trim()}`.trim() || null
      : undefined;

  const row = toSnakeCase({
    firstName,
    lastName,
    fullName,
    email,
    phone,
    jobTitle,
    companyId,
    linkedinUrl,
    website,
    city,
    state,
    country,
  });

  // Clean undefined keys
  Object.keys(row).forEach((key) => {
    if (row[key] === undefined) delete row[key];
  });

  const { error: personErr } = await supabase
    .from("people")
    .update(row)
    .eq("id", id)
    .eq("owner_id", ownerId);

  if (personErr) throw personErr;

  // Handle tags if provided
  if (tags !== undefined) {
    // Delete existing tags
    const { error: delErr } = await supabase
      .from("people_tags")
      .delete()
      .eq("people_id", id)
      .eq("owner_id", ownerId);

    if (delErr) throw delErr;

    if (Array.isArray(tags) && tags.length > 0) {
      const tagsPayload = tags.map((t: string) => ({
        owner_id: ownerId,
        people_id: id,
        tag: t.trim(),
      }));

      const { error: tagsErr } = await supabase.from("people_tags").insert(tagsPayload);
      if (tagsErr) throw tagsErr;
    }
  }

  return getPerson(ownerId, id);
}

export async function deletePeople(ownerId: string, ids: string[]) {
  const supabase = getSupabaseAdmin()!;
  const { error, count } = await supabase
    .from("people")
    .delete({ count: "exact" })
    .in("id", ids)
    .eq("owner_id", ownerId);

  if (error) throw error;
  return { deleted: count || 0 };
}

export async function getUniqueTags(ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("people_tags")
    .select("tag")
    .eq("owner_id", ownerId);

  if (error) throw error;

  const uniqueTags = Array.from(new Set((data || []).map((t: any) => t.tag)));
  return uniqueTags;
}
