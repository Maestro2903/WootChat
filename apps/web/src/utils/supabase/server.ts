import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { auth } from "@clerk/nextjs/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/**
 * Maximum chunk index we'll ever emit. Any orphan chunk above this is blasted.
 * A single Supabase JWT should never need more than ~8 chunks at 3180 bytes/chunk.
 */
const MAX_VALID_CHUNK_INDEX = 9;

/**
 * Actively delete all sb-* chunk cookies above MAX_VALID_CHUNK_INDEX.
 *
 * WHY: @supabase/ssr only deletes chunks it explicitly tracked in the current
 * request's setItems/removedItems. Orphan chunks from previous sessions with
 * MORE chunks are never cleaned up — they accumulate across sign-ins until
 * the Cookie header exceeds Node's limit → HTTP 431.
 *
 * This function runs in setAll() BEFORE writing the new chunk set, ensuring
 * old oversized chunk sets are always fully evicted.
 */
function blastOrphanChunks(
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  newCookiesToSet: { name: string; value: string; options?: Record<string, unknown> }[]
) {
  // Collect base names of all cookies being written (e.g. "sb-xxx-auth-token")
  const baseNames = new Set<string>();
  for (const c of newCookiesToSet) {
    // Strip trailing .N chunk suffix to get the base name
    baseNames.add(c.name.replace(/\.\d+$/, ""));
  }

  const expireOpts = {
    path: "/" as const,
    maxAge: 0,
    expires: new Date(0),
    httpOnly: true,
    sameSite: "lax" as const,
  };

  for (const base of baseNames) {
    // Delete chunks at indices > MAX_VALID_CHUNK_INDEX
    // (the new writeSet already handles 0..N via applyServerStorage)
    for (let i = MAX_VALID_CHUNK_INDEX + 1; i <= 40; i++) {
      const name = `${base}.${i}`;
      try {
        // Only bother if this chunk actually exists in the current request cookies
        // (calling set on non-existent cookie is harmless but wasteful)
        const existing = cookieStore.get(name);
        if (existing) {
          cookieStore.set(name, "", expireOpts);
        }
      } catch {
        // Route handlers can set cookies; server components cannot — ignore
      }
    }

    // Also delete the unchunked base cookie if we're writing chunked versions
    // (can happen when switching between session sizes)
    const hasChunks = newCookiesToSet.some(c => /\.\d+$/.test(c.name) && c.name.startsWith(base));
    if (hasChunks) {
      try {
        const existing = cookieStore.get(base);
        if (existing) {
          cookieStore.set(base, "", expireOpts);
        }
      } catch { /* ignore */ }
    }
  }
}

export const createClient = async (cookieStore: Awaited<ReturnType<typeof cookies>>) => {
  return createServerClient(
    supabaseUrl!,
    supabaseKey!,
    {
      cookies: {
        encode: "tokens-only",
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            // CRITICAL: blast orphan chunks BEFORE writing new ones
            // This prevents stale high-index chunks from accumulating across sessions
            blastOrphanChunks(cookieStore, cookiesToSet);

            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing user sessions.
          }
        },
      },
    },
  );
};

export const getClerkSupabaseClient = async () => {
  const { getToken } = await auth();
  const token = await getToken();

  return createSupabaseClient(
    supabaseUrl!,
    supabaseKey!,
    {
      global: {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    }
  );
};
