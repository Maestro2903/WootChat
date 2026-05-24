import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const supabase = await createClient(cookieStore);
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { name, messageTemplate, mediaUrl, mediaType, dailyLimit, minDelay, maxDelay } = body as {
    name?: string;
    messageTemplate?: string;
    mediaUrl?: string;
    mediaType?: string;
    dailyLimit?: number;
    minDelay?: number;
    maxDelay?: number;
  };

  if (!name || !messageTemplate) {
    return Response.json({ error: "name and messageTemplate are required" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("campaigns")
    .insert({
      name,
      message_template: messageTemplate,
      media_url: mediaUrl ?? null,
      media_type: mediaType ?? null,
      daily_limit: dailyLimit ?? 30,
      min_delay: minDelay ?? 45,
      max_delay: maxDelay ?? 180,
      owner_id: user.id,
    })
    .select()
    .single();

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ success: true, data: toCamel(data) }, { status: 201 });
}

// ── helpers ───────────────────────────────────────────────────────────────────

function toCamel(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).map(([k, v]) => [
      k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()),
      v,
    ])
  );
}
