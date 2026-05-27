import { cookies } from "next/headers";
import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";

const PROXY_TIMEOUT_MS = 15000;

async function handleProxy(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { userId } = await auth();
  const user = userId ? { id: userId } : null;
  const authError = userId ? null : new Error("Unauthorized");
  
  const supabase = await getClerkSupabaseClient();

  if (authError || !user) {
    console.error(`[Evolution Proxy] Auth Error:`, authError?.message || "No user found");
    return Response.json({ error: "App Auth Unauthorized" }, { status: 401 });
  }

  if (!process.env.EVOLUTION_API_URL || !process.env.EVOLUTION_API_KEY) {
    console.error("[Evolution Proxy] Server Configuration Error: Evolution API variables missing");
    return Response.json({ error: "Server Configuration Error" }, { status: 500 });
  }

  const resolvedParams = await params;
  const pathArray = resolvedParams.path;
  const pathSegment = pathArray.join('/');

  // ── TENANT ISOLATION SANITY CHECK ───────────────────────────────────────
  // Expected instance name derived from user's Clerk ID
  const expectedInstanceName = `user_${user.id.replace(/-/g, "").substring(0, 10)}`;

  // If path is instance-specific (has 3 or more segments), pathArray[2] is the instance name.
  // E.g., instance/connect/{instanceName}, chat/archiveChat/{instanceName}, message/sendText/{instanceName}
  if (pathArray.length >= 3) {
    const requestedInstance = pathArray[2];
    if (requestedInstance !== expectedInstanceName) {
      console.error(`[Evolution Proxy] Cross-Tenant Violation: User ${user.id} tried to access instance ${requestedInstance} instead of expected ${expectedInstanceName}`);
      return Response.json({ error: "Access Denied: Tenant Isolation Violation" }, { status: 403 });
    }
  }
  
  const isGlobalRoute = pathArray[0] === 'instance' && ['create', 'fetchInstances', 'delete'].includes(pathArray[1]);

  // For global delete of a specific instance: /instance/delete/{instanceName}
  // Ensure they are only deleting their own expected instance name!
  if (pathArray[0] === 'instance' && pathArray[1] === 'delete' && pathArray[2]) {
    if (pathArray[2] !== expectedInstanceName) {
      console.error(`[Evolution Proxy] Cross-Tenant Violation: User ${user.id} tried to delete instance ${pathArray[2]} instead of ${expectedInstanceName}`);
      return Response.json({ error: "Access Denied: Tenant Isolation Violation" }, { status: 403 });
    }
  }

  if (isGlobalRoute && !process.env.EVOLUTION_GLOBAL_KEY) {
    console.error("[Evolution Proxy] Server Configuration Error: EVOLUTION_GLOBAL_KEY missing for admin route");
    return Response.json({ error: "Server Configuration Error" }, { status: 500 });
  }

  const apiKey = isGlobalRoute ? process.env.EVOLUTION_GLOBAL_KEY : process.env.EVOLUTION_API_KEY;

  const { searchParams } = new URL(request.url);
  const query = searchParams.toString();
  
  const targetUrl = `${process.env.EVOLUTION_API_URL}/${pathSegment}${query ? `?${query}` : ''}`;

  const headers = new Headers();
  headers.set('apikey', apiKey as string);
  
  // Forward Content-Type if present
  const contentType = request.headers.get('content-type');
  if (contentType) {
    headers.set('content-type', contentType);
  }

  // Clone request body if not GET/HEAD
  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.text();

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), PROXY_TIMEOUT_MS);

  try {
    const response = await fetch(targetUrl, {
      method: request.method,
      headers,
      body,
      signal: controller.signal
    });
    
    clearTimeout(timeoutId);
    
    const respContentType = response.headers.get('content-type');
    if (respContentType && respContentType.includes('application/json')) {
      let data = await response.json();
      if (!response.ok) {
        console.error(`[Evolution Proxy] Failed API request to ${targetUrl} (Status: ${response.status}):`, data);
        return Response.json(data, { status: response.status });
      }

      // Intercept and filter fetchInstances so tenants only ever see their own connection!
      if (pathArray[0] === 'instance' && pathArray[1] === 'fetchInstances') {
        if (Array.isArray(data)) {
          data = data.filter((inst: any) => inst.name === expectedInstanceName);
          // Sanitize response: strip out redundant or sensitive metadata of other instances
          data = data.map((inst: any) => ({
            id: inst.id,
            name: inst.name,
            connectionStatus: inst.connectionStatus,
            ownerJid: inst.ownerJid,
            profileName: inst.profileName,
            profilePicUrl: inst.profilePicUrl,
            number: inst.number,
            token: inst.token, // required by UI page logic to save API details
          }));
        }
      }

      return Response.json(data, { status: response.status });
    }
    
    // For non-JSON responses (like image downloads/base64), return as blob/text
    return new Response(response.body, { 
      status: response.status, 
      headers: {
        'content-type': respContentType || 'text/plain'
      }
    });
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      console.error(`[Evolution Proxy] Request timeout after ${PROXY_TIMEOUT_MS}ms:`, targetUrl);
      return Response.json({ error: "Proxy Request Timeout", details: "Upstream server took too long to respond." }, { status: 504 });
    }
    console.error(`[Evolution Proxy] Request Failed for ${targetUrl}:`, err);
    const details = process.env.NODE_ENV === 'development' ? err.message : "An unexpected error occurred";
    return Response.json({ error: "Proxy Request Failed", details }, { status: 500 });
  }
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PUT = handleProxy;
export const DELETE = handleProxy;
export const PATCH = handleProxy;

