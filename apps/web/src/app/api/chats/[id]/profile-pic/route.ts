import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { fetchProfilePictureUrl } from "@/lib/evolution";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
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

  const resolvedParams = await params;
  const remoteJid = decodeURIComponent(resolvedParams.id);

  // Extract phone number from JID
  const number = remoteJid.endsWith('@g.us')
    ? remoteJid  // groups use full JID
    : remoteJid.replace(/@s\.whatsapp\.net$/, '').replace(/@lid$/, '');

  console.log(`[API] fetch profile pic: remoteJid=${remoteJid} number=${number} user=${user.id}`);

  const result = await fetchProfilePictureUrl(instanceData.instance_name, number);

  if (!result.success) {
    return Response.json({ error: result.error }, { status: 500 });
  }

  return Response.json({
    success: true,
    data: result.data,
  }, {
    headers: {
      // Cache for 5 minutes — profile pics change rarely
      'Cache-Control': 'private, max-age=300',
    },
  });
}
