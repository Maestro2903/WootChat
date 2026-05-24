import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { dispatchMessage, type MessagePayload } from "@/lib/evolution";

/**
 * POST /api/messages/send
 *
 * Body: MessagePayload (discriminated by `messageType`)
 *
 * Resolves the authenticated user's WhatsApp instance and
 * dispatches to the correct Evolution API endpoint via dispatchMessage().
 * All 11 message types are handled here — no per-type route files needed.
 */
export async function POST(request: Request) {
  // ── Auth ───────────────────────────────────────────────────────────────────
  const cookieStore = await cookies();
  const supabase = await createClient(cookieStore);

  // Support both cookie-based auth and Bearer token (for client-side calls)
  let user = null;
  const authHeader = request.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const { data } = await supabase.auth.getUser(authHeader.split(" ")[1]);
    user = data?.user;
  } else {
    const { data } = await supabase.auth.getUser();
    user = data?.user;
  }

  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // ── Instance lookup ────────────────────────────────────────────────────────
  const { data: instanceData, error: instanceError } = await supabase
    .from("whatsapp_instances")
    .select("instance_name")
    .eq("user_id", user.id)
    .single();

  if (instanceError || !instanceData) {
    return Response.json(
      { error: "No WhatsApp instance connected" },
      { status: 400 }
    );
  }

  // ── Parse & validate body ──────────────────────────────────────────────────
  let payload: MessagePayload;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!payload?.messageType) {
    return Response.json(
      { error: "Missing required field: messageType" },
      { status: 400 }
    );
  }

  // For non-reaction types, remoteJid is required
  if (payload.messageType !== "reaction" && !(payload as { remoteJid?: string }).remoteJid) {
    return Response.json(
      { error: "Missing required field: remoteJid" },
      { status: 400 }
    );
  }

  // ── Dispatch ───────────────────────────────────────────────────────────────
  console.log(
    `[Messages/send] user=${user.id} instance=${instanceData.instance_name} type=${payload.messageType}`
  );

  const result = await dispatchMessage(instanceData.instance_name, payload);

  if (!result.success) {
    console.error(
      `[Messages/send] dispatch failed type=${payload.messageType}:`,
      result.error
    );
    return Response.json({ error: result.error }, { status: 500 });
  }

  return Response.json({ success: true, data: result.response });
}
