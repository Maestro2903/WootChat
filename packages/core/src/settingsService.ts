import { getSupabaseAdmin } from "./config/supabase";
import { toCamelCase, toSnakeCase } from "./utils/dbMapping";

const DEFAULT_SETTINGS = {
  maxDailySends: 500,
  maxHourlySends: 50,
  queueSpeed: 1,
  minSendDelay: 30,
  maxSendDelay: 60,
  macroCooldownEnabled: true,
  macroCooldownMessages: 20,
  macroCooldownDelayMin: 10,
  workingHoursEnabled: false,
  workingHoursStart: "09:00",
  workingHoursEnd: "17:00",
  workingDays: ["1", "2", "3", "4", "5"],
  timezone: "UTC",
  retryCount: 3,
  retryDelay: 60,
  spamProtectionLevel: "standard",
};

export async function getSettings(ownerId: string) {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("user_settings")
    .select("*")
    .eq("owner_id", ownerId)
    .single();

  if (error && error.code !== "PGRST116") throw error;

  if (!data) {
    // Return default settings
    return { ownerId, ...DEFAULT_SETTINGS };
  }

  return toCamelCase(data);
}

export async function upsertSettings(ownerId: string, data: any) {
  const supabase = getSupabaseAdmin()!;

  const row = toSnakeCase({
    ...data,
    ownerId,
  });

  const { data: result, error } = await supabase
    .from("user_settings")
    .upsert(row)
    .select()
    .single();

  if (error) throw error;
  return toCamelCase(result);
}
