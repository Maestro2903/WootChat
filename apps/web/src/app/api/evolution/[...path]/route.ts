import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

async function handleProxy(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const cookieStore = await cookies();
  const supabase = await createClient(cookieStore);
  
  let user = null;
  let authError = null;

  const authHeader = request.headers.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    const { data, error } = await supabase.auth.getUser(token);
    user = data?.user;
    authError = error;
  } else {
    const { data, error } = await supabase.auth.getUser();
    user = data?.user;
    authError = error;
  }

  if (authError || !user) {
    console.error("Evolution Proxy Auth Error:", authError);
    return Response.json({ error: "App Auth Unauthorized" }, { status: 401 });
  }

  if (!process.env.EVOLUTION_API_URL || !process.env.EVOLUTION_API_KEY) {
    return Response.json({ error: "Server Configuration Error: Evolution API variables missing" }, { status: 500 });
  }

  const resolvedParams = await params;
  const pathSegment = resolvedParams.path.join('/');
  const { searchParams } = new URL(request.url);
  const query = searchParams.toString();
  
  const targetUrl = `${process.env.EVOLUTION_API_URL}/${pathSegment}${query ? `?${query}` : ''}`;

  const headers = new Headers();
  headers.set('apikey', process.env.EVOLUTION_API_KEY);
  
  // Forward Content-Type if present
  const contentType = request.headers.get('content-type');
  if (contentType) {
    headers.set('content-type', contentType);
  }

  // Clone request body if not GET/HEAD
  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.text();

  try {
    const response = await fetch(targetUrl, {
      method: request.method,
      headers,
      body,
    });
    
    const respContentType = response.headers.get('content-type');
    if (respContentType && respContentType.includes('application/json')) {
      const data = await response.json();
      if (!response.ok) {
        console.error("Evolution API failed:", targetUrl, response.status, data);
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
    return Response.json({ error: "Proxy Request Failed", details: err.message }, { status: 500 });
  }
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PUT = handleProxy;
export const DELETE = handleProxy;
export const PATCH = handleProxy;
