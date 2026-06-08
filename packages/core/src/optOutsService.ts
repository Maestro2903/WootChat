import { getSupabaseAdmin } from "./config/supabase";
import { toCamelCase } from "./utils/dbMapping";

export async function getOptOuts(ownerId: string, search?: string) {
  const supabase = getSupabaseAdmin()!;

  let query = supabase
    .from("leads")
    .select(
      "id, business_name, phone_number, stopped_reason, created_at, campaign_id, campaign:campaigns(name)"
    )
    .eq("owner_id", ownerId)
    .not("stopped_reason", "is", null);

  if (search?.trim()) {
    query = query.or(
      `business_name.ilike.%${search.trim()}%,phone_number.ilike.%${search.trim()}%`
    );
  }

  const { data, error } = await query.order("created_at", { ascending: false });

  if (error) throw error;

  return toCamelCase(data || []);
}

export async function removeOptOut(leadId: string, ownerId: string) {
  const supabase = getSupabaseAdmin()!;

  const { data, error } = await supabase
    .from("leads")
    .update({
      stopped_reason: null,
      status: "pending",
    })
    .eq("id", leadId)
    .eq("owner_id", ownerId)
    .select()
    .single();

  if (error) throw error;
  return toCamelCase(data);
}
