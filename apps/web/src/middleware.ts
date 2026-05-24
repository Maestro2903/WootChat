import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/middleware';
import { purgeOrphanCookies, countSupabaseCookies } from '@/utils/supabase/cookie-cleanup';

/**
 * Next.js Middleware — Supabase Session Refresh + Route Protection
 *
 * FIXES:
 * 1. Cookie duplication fix: createClient now uses the canonical Supabase SSR
 *    pattern (response created once, mutated in-place).
 * 2. API routes excluded from middleware: prevents every dashboard API call
 *    from triggering a token refresh + Set-Cookie write, which was the primary
 *    source of cookie accumulation leading to HTTP 431 errors.
 * 3. Auth callback excluded: allows the PKCE code exchange to proceed uninterrupted.
 * 4. Orphan cookie purge: purgeOrphanCookies() actively expires stale/orphan
 *    sb-*-auth-token.N chunks on every request when header size exceeds 6KB.
 *    This is the permanent fix for the "keeps coming back" 431 issue.
 * 5. 431-Guard: If the Cookie header already exceeds a safe threshold, return
 *    the cleanup HTML directly from middleware. Do not redirect first: the
 *    redirected request would carry the same bloated Cookie header and can 431
 *    before /api/auth/clear-cookies has a chance to run.
 *
 * MATCHER:
 *  Excludes: _next/static, _next/image, favicon.ico, api/, auth/callback, public assets
 *  This is intentional — Supabase session refresh should NOT run on API routes,
 *  as those routes authenticate via cookie directly in the route handler.
 */

/**
 * Maximum safe Cookie header size before we proactively redirect to the
 * nuclear clear-cookies endpoint. Keep this below common runtime/proxy limits
 * so middleware can still run and clear the browser before it hits a 431.
 */
const COOKIE_HARD_LIMIT_BYTES = 6_144; // 6 KB

function redirectWithSupabaseCookies(response: NextResponse, url: URL) {
  const redirect = NextResponse.redirect(url);
  response.cookies.getAll().forEach((cookie) => {
    redirect.cookies.set(cookie);
  });
  for (const key of ['cache-control', 'expires', 'pragma']) {
    const value = response.headers.get(key);
    if (value) redirect.headers.set(key, value);
  }
  return redirect;
}

function createSessionResetResponse(request: NextRequest, cookieBytes: number) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const projectRef = supabaseUrl
    .replace(/^https?:\/\//, '')
    .replace(/\.supabase\.co\/?$/, '');

  const bases = new Set<string>();
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith('sb-')) {
      bases.add(cookie.name.replace(/\.\d+$/, ''));
    }
  }
  if (projectRef) {
    bases.add(`sb-${projectRef}-auth-token`);
    bases.add(`sb-${projectRef}-auth-token-code-verifier`);
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Clearing session</title>
  <style>
    body { font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #fafafa; color: #111827; }
    p { color: #4b5563; font-size: 14px; margin: 0; }
  </style>
</head>
<body>
  <p>Clearing stale session cookies...</p>
  <script>
    (function () {
      try {
        var stores = [window.localStorage, window.sessionStorage];
        stores.forEach(function (store) {
          var keys = [];
          for (var i = 0; i < store.length; i++) {
            var key = store.key(i);
            if (key && (key.indexOf('sb-') === 0 || key.indexOf('supabase') === 0)) keys.push(key);
          }
          keys.forEach(function (key) { store.removeItem(key); });
        });
      } catch (e) {}

      document.cookie.split(';').forEach(function (entry) {
        var name = entry.trim().split('=')[0];
        if (name && (name.indexOf('sb-') === 0 || name.indexOf('supabase') === 0)) {
          document.cookie = name + '=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
        }
      });

      window.location.replace('/login?cleared=1');
    })();
  </script>
</body>
</html>`;

  const response = new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Session-Reset': `cookie-header-${cookieBytes}`,
    },
  });

  const expireOptions = {
    path: '/',
    maxAge: 0,
    expires: new Date(0),
    httpOnly: true,
    sameSite: 'lax' as const,
  };

  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith('sb-') || cookie.name.startsWith('supabase')) {
      response.cookies.set(cookie.name, '', expireOptions);
    }
  }

  for (const base of bases) {
    response.cookies.set(base, '', expireOptions);
    for (let i = 0; i <= 80; i++) {
      response.cookies.set(`${base}.${i}`, '', expireOptions);
    }
  }

  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── 431-Guard ────────────────────────────────────────────────────────────
  // Check cookie header size BEFORE doing anything else.
  // If it's already over the hard limit, return the reset page immediately.
  // Do not call createClient() and do not redirect to another route.
  const cookieHeader = request.headers.get('cookie') ?? '';
  const cookieBytes = new TextEncoder().encode(cookieHeader).length;

  if (cookieBytes > COOKIE_HARD_LIMIT_BYTES) {
    console.warn(
      `[Middleware] Large Cookie header (${cookieBytes} bytes) exceeds ` +
      `${COOKIE_HARD_LIMIT_BYTES}B limit on ${pathname}. Returning session reset page.`
    );
    return createSessionResetResponse(request, cookieBytes);
  }
  // ─────────────────────────────────────────────────────────────────────────

  const { supabase, response } = createClient(request);

  // getClaims() verifies the JWT and can do so locally with asymmetric signing
  // keys, avoiding the per-navigation Auth API round trip from getUser().
  const { data: claimsData } = await supabase.auth.getClaims();
  const isAuthenticated = Boolean(claimsData?.claims?.sub);

  // ── Orphan cookie cleanup ─────────────────────────────────────────────────
  // Purge stale sb-*-auth-token chunks that accumulate across sign-ins.
  // This is what causes HTTP 431 to keep coming back: old oversized chunk sets
  // are not cleaned up by @supabase/ssr because it only deletes chunks it
  // explicitly wrote in the current request cycle.
  purgeOrphanCookies(request, response);
  // ─────────────────────────────────────────────────────────────────────────

  if (process.env.NODE_ENV === 'development') {
    const cookieHeader = request.headers.get('cookie') || '';
    const cookieSize = new TextEncoder().encode(cookieHeader).length;
    const sbCount = countSupabaseCookies(request);
    if (cookieSize > 4096) {
      console.warn(
        `[Middleware] ⚠️  Large cookie header on ${pathname}: ${cookieSize} bytes` +
        ` (${cookieHeader.split(';').length} total, ${sbCount} sb-* cookies)`
      );
    }
  }

  // Protected routes that require authentication
  const isProtected =
    pathname === '/' ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/campaigns') ||
    pathname.startsWith('/chats') ||
    pathname.startsWith('/queue') ||
    pathname.startsWith('/leads') ||
    pathname.startsWith('/templates') ||
    pathname.startsWith('/automations') ||
    pathname.startsWith('/instances') ||
    pathname.startsWith('/settings');

  if (!isAuthenticated && isProtected) {
    const redirectUrl = new URL('/login', request.url);
    return redirectWithSupabaseCookies(response, redirectUrl);
  }

  // If user is logged in and hits login/signup, redirect to dashboard
  if (isAuthenticated && (pathname === '/login' || pathname === '/signup')) {
    return redirectWithSupabaseCookies(response, new URL('/', request.url));
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths EXCEPT:
     *  - _next/static  (static assets)
     *  - _next/image   (image optimization)
     *  - favicon.ico   (browser icon)
     *  - api/          (API routes — auth is handled in each route handler)
     *  - auth/callback (PKCE code exchange must not be intercepted)
     *  - Public assets (svg, png, jpg, jpeg, gif, webp, woff2)
     *
     * CRITICAL: Excluding api/ prevents cookie accumulation from the 10-second
     * dashboard polling and other API calls triggering token refreshes.
     */
    '/((?!_next/static|_next/image|favicon.ico|api/|auth/callback|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)',
  ],
};
