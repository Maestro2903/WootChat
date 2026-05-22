import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/middleware';

/**
 * Next.js Middleware — Supabase Session Refresh
 *
 * This middleware runs on every matched route and:
 *  1. Refreshes the Supabase access token cookie if it's about to expire
 *  2. Passes the refreshed session downstream
 *
 * PHASE A COMPATIBILITY:
 *  - Does NOT redirect unauthenticated users yet (all routes remain accessible)
 *  - This is intentional — authentication is currently optional
 *  - When ready to enforce auth, add redirect logic below the getUser() call
 *
 * PHASE B PLAN:
 *  Uncomment the redirect block below to enforce auth on protected routes.
 */
export async function middleware(request: NextRequest) {
  const { supabase, response } = await createClient(request);

  // ── PHASE B: Auth Enforcement ──────
  const { data: { user } } = await supabase.auth.getUser()
  const isProtected = request.nextUrl.pathname === '/' ||
                      request.nextUrl.pathname.startsWith('/dashboard') ||
                      request.nextUrl.pathname.startsWith('/campaigns') ||
                      request.nextUrl.pathname.startsWith('/chats') ||
                      request.nextUrl.pathname.startsWith('/queue') ||
                      request.nextUrl.pathname.startsWith('/settings');
  
  if (!user && isProtected) {
    return NextResponse.redirect(new URL('/login', request.url))
  }
  // ─────────────────────────────────────────────────────────────────────────

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths EXCEPT:
     *  - _next/static (static assets)
     *  - _next/image (image optimization)
     *  - favicon.ico
     *  - public images/fonts
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)',
  ],
};
