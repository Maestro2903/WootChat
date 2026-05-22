import { getSupabaseAdmin } from "../config/supabase";
import { toCamelCase, toSnakeCase } from "../utils/dbMapping";

export const getTemplates = async (ownerId: string) => {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("templates")
    .select("*")
    .eq("owner_id", ownerId)
    .order("updated_at", { ascending: false });

  if (error) throw error;
  return toCamelCase(data);
};

export const getTemplateById = async (id: string, ownerId: string) => {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("templates")
    .select("*")
    .eq("id", id)
    .eq("owner_id", ownerId)
    .single();

  if (error && error.code !== 'PGRST116') throw error; // ignore no rows found
  return data ? toCamelCase(data) : null;
};

export const createTemplate = async (ownerId: string, data: { name: string; content: string }) => {
  const supabase = getSupabaseAdmin()!;
  const { data: result, error } = await supabase
    .from("templates")
    .insert(toSnakeCase({ ...data, ownerId }))
    .select()
    .single();

  if (error) throw error;
  return toCamelCase(result);
};

export const updateTemplate = async (id: string, ownerId: string, data: { name?: string; content?: string }) => {
  const supabase = getSupabaseAdmin()!;
  const { data: result, error } = await supabase
    .from("templates")
    .update(toSnakeCase(data))
    .eq("id", id)
    .eq("owner_id", ownerId)
    .select()
    .single();

  if (error) throw error;
  return toCamelCase(result);
};

export const deleteTemplate = async (id: string, ownerId: string) => {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("templates")
    .delete()
    .eq("id", id)
    .eq("owner_id", ownerId)
    .select()
    .single();

  if (error) throw error;
  return toCamelCase(data);
};
