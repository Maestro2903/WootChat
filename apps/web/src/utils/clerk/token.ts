/**
 * Clerk browser-side token helpers.
 *
 * Replaces `getAccessToken` from the old Supabase browser singleton.
 * These functions work in browser-only contexts (client components, hooks, SDKs).
 * For server components / route handlers use `auth()` from `@clerk/nextjs/server`.
 */

/**
 * Token cache — avoids calling clerk.session.getToken() on every API request.
 *
 * WHY: getToken() verifies the JWT signature and may trigger a network refresh.
 * Clerk tokens are valid for 60 seconds; we cache for 50s leaving a 10s buffer
 * for refresh before expiry. A simple module-level cache is safe here because
 * the browser is single-user — no cross-user contamination risk.
 */
let _cachedToken: string | null = null;
let _tokenExpiresAt = 0;

/**
 * Returns the current Clerk session JWT for use in API / SSE requests.
 * Cached for 50 seconds to avoid per-request network round-trips.
 */
export async function getClerkToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  const now = Date.now();
  if (_cachedToken && now < _tokenExpiresAt) {
    return _cachedToken;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const clerk = (window as any).Clerk;
    if (!clerk?.session) return null;
    const token = (await clerk.session.getToken()) ?? null;
    _cachedToken = token;
    // Cache for 50s — Clerk tokens expire at 60s, giving a 10s refresh window
    _tokenExpiresAt = now + 50_000;
    return token;
  } catch {
    return null;
  }
}

/**
 * Invalidate the cached token — call this after sign-out or user switch.
 */
export function invalidateClerkToken(): void {
  _cachedToken = null;
  _tokenExpiresAt = 0;
}

/**
 * Returns the current Clerk user ID synchronously.
 * Used to filter Supabase DB queries by owner_id.
 */
export function getClerkUserId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const clerk = (window as any).Clerk;
    return clerk?.user?.id ?? null;
  } catch {
    return null;
  }
}
