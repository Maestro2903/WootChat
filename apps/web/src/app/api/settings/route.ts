import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await getClerkSupabaseClient();
  
  let { data: settings, error } = await supabase
    .from("user_settings")
    .select("*")
    .eq("owner_id", userId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // If no settings exist yet, return a default object so the UI doesn't break
  if (!settings) {
    settings = {
      owner_id: userId,
      max_daily_sends: 500,
      max_hourly_sends: 50,
      queue_speed: 1,
      min_send_delay: 30,
      max_send_delay: 60,
      macro_cooldown_enabled: true,
      macro_cooldown_messages: 20,
      macro_cooldown_delay_min: 10,
      working_hours_enabled: false,
      working_hours_start: "09:00",
      working_hours_end: "17:00",
      working_days: ["1", "2", "3", "4", "5"],
      timezone: "UTC",
      retry_count: 3,
      retry_delay: 60,
      spam_protection_level: "standard",
    };
  }

  return NextResponse.json({ success: true, data: settings });
}

export async function PATCH(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const supabase = await getClerkSupabaseClient();

    // upsert the settings
    const { data: updatedSettings, error } = await supabase
      .from("user_settings")
      .upsert({
        owner_id: userId,
        ...body,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, data: updatedSettings });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
