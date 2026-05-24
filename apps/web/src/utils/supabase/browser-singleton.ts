/**
 * Singleton Supabase browser client.
 *
 * WHY THIS EXISTS:
 * `createBrowserClient()` starts an internal `autoRefreshToken` timer that
 * silently refreshes the JWT and WRITES new chunked `sb-*` cookies to the
 * browser. If you call `createBrowserClient()` on every function call or
 * component render, you spawn multiple independent autoRefresh timers that
 * all race to write cookies — causing chunk accumulation and HTTP 431.
 *
 * This module guarantees exactly ONE browser client instance per page lifetime.
 */
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

let _instance: SupabaseClient | null = null;

export function getBrowserClient(): SupabaseClient {
  if (!_instance) {
    const isBrowser = typeof window !== 'undefined';

    _instance = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        cookies: {
          encode: 'tokens-only',
          ...(isBrowser
            ? {}
            : {
                getAll: () => [],
                setAll: () => {},
              }),
        },
        auth: {
          autoRefreshToken: isBrowser,
          detectSessionInUrl: isBrowser,
          persistSession: isBrowser,
          ...(isBrowser
            ? {}
            : {
                userStorage: {
                  getItem: () => null,
                  setItem: () => {},
                  removeItem: () => {},
                },
              }),
        },
      },
    );
  }
  return _instance;
}

/**
 * Get the current access token without triggering a session refresh.
 * Uses the in-memory cached session from the singleton client.
 *
 * Falls back to null gracefully — callers should handle unauthenticated state.
 */
export async function getAccessToken(): Promise<string | null> {
  try {
    const supabase = getBrowserClient();
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}
