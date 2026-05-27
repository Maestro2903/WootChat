/**
 * Supabase browser client utilities.
 *
 * CHANGED: Supabase is now used as a database only — Clerk handles auth.
 * - `getAccessToken` removed (use `getClerkToken` from `@/utils/clerk/token` instead)
 * - `getBrowserClient` kept for public/anonymous reads (no auth headers)
 * - `getClerkSupabaseClient` returns a Supabase client authenticated with the
 *    current Clerk session JWT so that RLS policies still enforce ownership.
 *    The client is memoized per token — no new instance created unless the JWT changes.
 */

import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getClerkToken } from '@/utils/clerk/token';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

// ── Anonymous singleton ────────────────────────────────────────────────────
let _anonInstance: SupabaseClient | null = null;

/**
 * Anonymous Supabase client (no auth headers). SSR-safe — no window access.
 * Use this for public reads or when you pass auth via headers explicitly.
 */
export function getBrowserClient(): SupabaseClient {
  if (!_anonInstance) {
    _anonInstance = createClient(supabaseUrl, supabaseKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });
  }
  return _anonInstance;
}


// ── Clerk-authenticated singleton ─────────────────────────────────────────
// Memoized per-token: reuse the same client while the JWT hasn't changed.
// When the Clerk token rotates (every ~60s), a fresh client is created once.
let _clerkClient: SupabaseClient | null = null;
let _clerkClientToken: string | null = null;

/**
 * Returns a Supabase client authenticated with the current Clerk session JWT.
 *
 * WHY: With Clerk as Third-Party Auth provider in Supabase, passing the Clerk JWT
 * as the Authorization header tells Supabase to trust the token and use the
 * embedded `sub` claim as `auth.uid()` for RLS policies.
 *
 * PERFORMANCE: The client is memoized — if the token hasn't changed since the
 * last call, the exact same client instance is returned with zero allocation cost.
 */
export async function getClerkSupabaseClient(): Promise<SupabaseClient> {
  const token = await getClerkToken();

  // Return memoized client if token is unchanged
  if (_clerkClient && token === _clerkClientToken) {
    return _clerkClient;
  }

  _clerkClientToken = token;
  _clerkClient = createClient(supabaseUrl, supabaseKey, {
    global: {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });

  return _clerkClient;
}
