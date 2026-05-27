import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';

/**
 * Next.js Middleware — Clerk Authentication + Route Protection
 *
 * Replaces the previous Supabase session refresh middleware entirely.
 * Clerk handles JWT issuance, refresh, and session management — no cookie
 * chunking or 431-guard hacks needed.
 *
 * Protected routes redirect unauthenticated users to /login.
 * Authenticated users hitting /login or /signup are redirected to /.
 */

const isProtectedRoute = createRouteMatcher([
  '/',
  '/dashboard(.*)',
  '/campaigns(.*)',
  '/chats(.*)',
  '/queue(.*)',
  '/leads(.*)',
  '/templates(.*)',
  '/automations(.*)',
  '/instances(.*)',
  '/settings(.*)',
]);

const isAuthRoute = createRouteMatcher(['/login(.*)', '/signup(.*)']);

export default clerkMiddleware(async (auth, req) => {
  const { userId } = await auth();

  // Redirect authenticated users away from login/signup
  if (userId && isAuthRoute(req)) {
    return NextResponse.redirect(new URL('/', req.url));
  }

  // Protect app routes — redirects to /login (configured via signInUrl in ClerkProvider)
  if (!userId && isProtectedRoute(req)) {
    return (await auth()).redirectToSignIn({ returnBackUrl: req.url });
  }
});

export const config = {
  matcher: [
    /*
     * Match all request paths EXCEPT:
     *  - _next/static  (static assets)
     *  - _next/image   (image optimization)
     *  - favicon.ico
     *  - Public assets (svg, png, jpg, jpeg, gif, webp, woff2)
     *
     * NOTE: api/ routes are intentionally NOT excluded — Clerk middleware must
     * run on API routes so that auth() can read the session. The middleware
     * only redirects unprotected page routes (see isProtectedRoute above);
     * API routes simply pass through with the Clerk context attached.
     *
     * api/webhooks/ is public — Evolution POSTs here without a Clerk token.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)',
    '/__clerk/(.*)',
  ],
};
