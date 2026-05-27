import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";

const PROXY_TIMEOUT_MS = 15000;

/**
 * Derive the deterministic Evolution instance name for a Clerk user.
 * Must stay in sync with all other places this name is computed.
 */
function deriveInstanceName(userId: string): string {
  return `user_${userId.replace(/-/g, "").substring(0, 10)}`;
}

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

  // ── TENANT ISOLATION: Derive expected instance name ──────────────────────────
  const expectedInstanceName = deriveInstanceName(user.id);

  // ── PHASE 1 SECURITY FIX: Validate instance/create body ─────────────────────
  // The global admin key is used for create/delete/fetchInstances. Without body
  // validation on create, a malicious caller could send any instanceName and
  // register (or overwrite) another tenant's instance in the Evolution runtime.
  let requestBody: string | undefined;

  if (pathArray[0] === 'instance' && pathArray[1] === 'create') {
    if (request.method !== 'POST') {
      return Response.json({ error: "Method Not Allowed" }, { status: 405 });
    }

    // Buffer the body so we can (a) validate it, (b) forward it unchanged
    try {
      requestBody = await request.text();
    } catch {
      console.error(`[Evolution Proxy] [SECURITY] Failed to read request body for instance/create`);
      return Response.json({ error: "Failed to read request body" }, { status: 400 });
    }

    // Attempt to parse JSON for validation
    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(requestBody);
    } catch {
      console.error(
        `[Evolution Proxy] [SECURITY] Malformed JSON body for instance/create from user ${user.id}`
      );
      return Response.json({ error: "Invalid JSON body for instance/create" }, { status: 400 });
    }

    // Defensive: ensure body is a plain object
    if (typeof parsedBody !== 'object' || parsedBody === null || Array.isArray(parsedBody)) {
      console.error(
        `[Evolution Proxy] [SECURITY] Non-object body for instance/create from user ${user.id}`
      );
      return Response.json({ error: "Request body must be a JSON object" }, { status: 400 });
    }

    const body = parsedBody as Record<string, unknown>;

    // Enforce instanceName presence and type
    if (!('instanceName' in body)) {
      console.error(
        `[Evolution Proxy] [SECURITY] Missing instanceName in instance/create body from user ${user.id}`
      );
      return Response.json({ error: "instanceName is required" }, { status: 400 });
    }

    if (typeof body.instanceName !== 'string') {
      console.error(
        `[Evolution Proxy] [SECURITY] Non-string instanceName in instance/create body from user ${user.id}`
      );
      return Response.json({ error: "instanceName must be a string" }, { status: 400 });
    }

    // THE CRITICAL CHECK: reject any attempt to create under a different name
    if (body.instanceName !== expectedInstanceName) {
      console.error(
        `[Evolution Proxy] [SECURITY VIOLATION] Cross-tenant instance creation blocked: ` +
        `user=${user.id} attempted instanceName="${body.instanceName}" ` +
        `but expected="${expectedInstanceName}"`
      );
      return Response.json(
        {
          error: "Access Denied: Instance name does not match your tenant identity",
          expected: expectedInstanceName,
        },
        { status: 403 }
      );
    }

    console.log(
      `[Evolution Proxy] [AUDIT] instance/create authorized: user=${user.id} instanceName="${expectedInstanceName}"`
    );
  }

  // ── TENANT ISOLATION: path-segment instance name guard ──────────────────────
  // For routes where the instance name is in pathArray[2] (e.g. instance/connect/{name})
  if (pathArray.length >= 3) {
    const requestedInstance = pathArray[2];
    if (requestedInstance !== expectedInstanceName) {
      console.error(
        `[Evolution Proxy] [SECURITY VIOLATION] Cross-tenant path access: ` +
        `user=${user.id} tried instance "${requestedInstance}" expected "${expectedInstanceName}"`
      );
      return Response.json({ error: "Access Denied: Tenant Isolation Violation" }, { status: 403 });
    }
  }

  // ── TENANT ISOLATION: instance/delete body guard (belt-and-suspenders) ──────
  if (pathArray[0] === 'instance' && pathArray[1] === 'delete' && pathArray[2]) {
    if (pathArray[2] !== expectedInstanceName) {
      console.error(
        `[Evolution Proxy] [SECURITY VIOLATION] Cross-tenant delete: ` +
        `user=${user.id} tried to delete "${pathArray[2]}" expected "${expectedInstanceName}"`
      );
      return Response.json({ error: "Access Denied: Tenant Isolation Violation" }, { status: 403 });
    }
  }

  const isGlobalRoute = pathArray[0] === 'instance' && ['create', 'fetchInstances', 'delete'].includes(pathArray[1]);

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

  // Use the already-buffered body for instance/create, otherwise stream from request
  let body: string | undefined;
  if (requestBody !== undefined) {
    // Already read above for instance/create validation
    body = requestBody;
  } else {
    body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.text();
  }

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

      // Intercept and filter fetchInstances so tenants only ever see their own instance
      if (pathArray[0] === 'instance' && pathArray[1] === 'fetchInstances') {
        if (Array.isArray(data)) {
          data = data.filter((inst: any) => inst.name === expectedInstanceName);
          // Sanitize: strip out sensitive fields from other instances that slipped through
          data = data.map((inst: any) => ({
            id: inst.id,
            name: inst.name,
            connectionStatus: inst.connectionStatus,
            ownerJid: inst.ownerJid,
            profileName: inst.profileName,
            profilePicUrl: inst.profilePicUrl,
            number: inst.number,
            token: inst.token, // required by UI logic to save API details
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
