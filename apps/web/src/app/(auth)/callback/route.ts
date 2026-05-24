import { type NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';

/**
 * Auth Callback Route — PKCE Code Exchange
 *
 * This route handles the server-side leg of the PKCE OAuth/email flow.
 *
 * Flow:
 *  1. Supabase sends the user back to /auth/callback?code=<code>
 *  2. This handler exchanges the code for a session
 *  3. The session is persisted server-side in cookies via createClient's setAll
 *  4. User is redirected to the app (or back to login on error)
 *
 * WHY THIS IS NEEDED:
 *  Without this route, the browser client (createBrowserClient) attempts to
 *  exchange the PKCE code itself via detectSessionInUrl. This works, but it
 *  sets cookies client-side only — the server-side middleware sees no session
 *  on the first navigation, triggering a redirect loop that compounds cookie
 *  writes and eventually causes HTTP 431.
 *
 *  By handling the exchange server-side, we guarantee the session is in
 *  server cookies before the first redirect to the protected route.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/';
  const error = searchParams.get('error');
  const errorDescription = searchParams.get('error_description');

  // Handle OAuth errors (e.g., user denied consent)
  if (error) {
    console.error('[Auth Callback] OAuth error:', error, errorDescription);
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(errorDescription || error)}`, origin)
    );
  }

  if (!code) {
    // No code — user may have landed here directly; redirect to login
    console.warn('[Auth Callback] No code parameter in callback URL');
    return NextResponse.redirect(new URL('/login', origin));
  }

  try {
    const cookieStore = await cookies();
    const supabase = await createClient(cookieStore);

    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

    if (exchangeError) {
      console.error('[Auth Callback] Code exchange failed:', exchangeError.message);
      return NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent(exchangeError.message)}`, origin)
      );
    }

    // Exchange succeeded — redirect to the protected app
    // Use the `next` param to support post-auth deep linking
    const redirectTo = next.startsWith('/') ? next : '/';
    return NextResponse.redirect(new URL(redirectTo, origin));

  } catch (err) {
    console.error('[Auth Callback] Unexpected error:', err);
    return NextResponse.redirect(new URL('/login?error=auth_callback_failed', origin));
  }
}
