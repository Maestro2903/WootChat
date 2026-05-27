import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { checkIsWhatsApp } from "@/lib/evolution";

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const user = { id: userId };
  const supabase = await getClerkSupabaseClient();
  const error = null;

  if (error || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: instanceData } = await supabase
    .from("whatsapp_instances")
    .select("instance_name")
    .eq("user_id", user.id)
    .single();

  if (!instanceData) {
    return Response.json({ error: "No WhatsApp instance connected" }, { status: 400 });
  }

  let body: { numbers: string[] };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!Array.isArray(body.numbers) || body.numbers.length === 0) {
    return Response.json({ error: "numbers array is required and cannot be empty" }, { status: 400 });
  }

  // Cap at 50 numbers per request to avoid abuse
  if (body.numbers.length > 50) {
    return Response.json({ error: "Maximum 50 numbers per request" }, { status: 400 });
  }

  // Strip any + prefix and non-digit chars for consistency
  const cleanNumbers = body.numbers.map((n) => n.replace(/^\+/, '').replace(/\D/g, ''));

  console.log(`[API] checkIsWhatsApp: ${cleanNumbers.length} numbers user=${user.id}`);

  const result = await checkIsWhatsApp(instanceData.instance_name, cleanNumbers);

  if (!result.success) {
    return Response.json({ error: result.error }, { status: 500 });
  }

  return Response.json({ success: true, data: result.data });
}
