import { getSupabaseAdmin } from "./config/supabase";
import { toCamelCase, toSnakeCase } from "./utils/dbMapping";

export async function getInstance(userId: string) {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("whatsapp_instances")
    .select("*")
    .eq("user_id", userId)
    .single();

  if (error && error.code !== "PGRST116") throw error;
  return data ? toCamelCase(data) : null;
}

export async function upsertInstance(
  userId: string,
  instanceName: string,
  data: any
) {
  const supabase = getSupabaseAdmin()!;

  // First check if an instance for this user already exists
  const { data: existing } = await supabase
    .from("whatsapp_instances")
    .select("id")
    .eq("user_id", userId)
    .single();

  const row = toSnakeCase({
    ...data,
    userId,
    instanceName,
  });

  let result;
  if (existing) {
    const { data: updated, error } = await supabase
      .from("whatsapp_instances")
      .update(row)
      .eq("id", existing.id)
      .select()
      .single();

    if (error) throw error;
    result = updated;
  } else {
    const { data: inserted, error } = await supabase
      .from("whatsapp_instances")
      .insert(row)
      .select()
      .single();

    if (error) throw error;
    result = inserted;
  }

  return toCamelCase(result);
}

export async function deleteInstance(instanceName: string, userId: string) {
  const supabase = getSupabaseAdmin()!;
  const { error } = await supabase
    .from("whatsapp_instances")
    .delete()
    .eq("instance_name", instanceName)
    .eq("user_id", userId);

  if (error) throw error;
  return { success: true };
}
