import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';

/**
 * GET /api/auth/clear-cookies
 *
 * Nuclear session reset endpoint.
 *
 * WHY A FULL HTML RESPONSE INSTEAD OF A REDIRECT:
 * The old approach (307 redirect + Set-Cookie headers) only cleared httpOnly
 * server-side cookies. The Supabase browser client ALSO stores the session in
 * localStorage (key: "sb-<project>-auth-token"). When the /login page loaded,
 * createBrowserClient read the localStorage session and immediately re-wrote
 * all 39 chunked cookies — putting us right back at HTTP 431.
 *
 * This endpoint now returns a tiny HTML page that:
 *  1. Clears ALL localStorage keys starting with "sb-"
 *  2. Clears ALL sessionStorage keys starting with "sb-"
 *  3. Clears ALL document.cookie entries (non-httpOnly)
 *  4. THEN redirects to /login
 *
 * The server simultaneously sets Set-Cookie headers to expire all httpOnly
 * sb-* cookies (which JS cannot touch).
 *
 * Together these two actions wipe EVERY trace of the Supabase session.
 */
export async function GET(request: NextRequest) {
  const cookieStore = await cookies();
  const allCookies = cookieStore.getAll();
  const supabaseCookies = allCookies.filter(c => c.name.startsWith('sb-'));

  const expireOpts = {
    path: '/',
    maxAge: 0,
    expires: new Date(0),
    httpOnly: true,
    sameSite: 'lax' as const,
  };

  // Build the HTML that wipes localStorage + sessionStorage + client cookies
  const projectRef = process.env.NEXT_PUBLIC_SUPABASE_URL
    ?.replace('https://', '')
    .replace('.supabase.co', '') ?? '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Clearing session…</title>
  <style>
    body { font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #faf9f7; color: #191919; }
    .box { text-align: center; }
    .spinner { width: 32px; height: 32px; border: 3px solid #e5e3df; border-top-color: #6366f1; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 16px; }
    @keyframes spin { to { transform: rotate(360deg); } }
    p { color: #6b6b6b; font-size: 14px; margin: 0; }
  </style>
</head>
<body>
  <div class="box">
    <div class="spinner"></div>
    <p>Clearing session&hellip;</p>
  </div>
  <script>
    (function() {
      // 1. Clear ALL sb-* keys from localStorage
      var lsKeys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && (k.startsWith('sb-') || k.startsWith('supabase'))) lsKeys.push(k);
      }
      lsKeys.forEach(function(k) { localStorage.removeItem(k); });

      // 2. Clear ALL sb-* keys from sessionStorage
      var ssKeys = [];
      for (var i = 0; i < sessionStorage.length; i++) {
        var k = sessionStorage.key(i);
        if (k && (k.startsWith('sb-') || k.startsWith('supabase'))) ssKeys.push(k);
      }
      ssKeys.forEach(function(k) { sessionStorage.removeItem(k); });

      // 3. Expire all sb-* cookies visible to JS (non-httpOnly)
      document.cookie.split(';').forEach(function(c) {
        var name = c.trim().split('=')[0];
        if (name && name.startsWith('sb-')) {
          document.cookie = name + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/';
        }
      });

      // 4. Navigate to /login (cleared=1 triggers a success banner)
      window.location.replace('/login?cleared=1');
    })();
  </script>
</body>
</html>`;

  const response = new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });

  // Expire all httpOnly sb-* cookies server-side
  for (const cookie of supabaseCookies) {
    response.cookies.set(cookie.name, '', expireOpts);
  }

  // Also blast chunks 0..40 proactively even if not in the current cookie store
  // (handles cases where the browser sends chunks the server can't read due to 431 truncation)
  const projectCookieBase = `sb-${projectRef}-auth-token`;
  for (let i = 0; i <= 40; i++) {
    response.cookies.set(`${projectCookieBase}.${i}`, '', expireOpts);
  }
  response.cookies.set(projectCookieBase, '', expireOpts);

  return response;
}
