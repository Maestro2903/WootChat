import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

/**
 * Creates a Supabase server client for use in Next.js middleware.
 *
 * CRITICAL FIX: `supabaseResponse` is created ONCE outside `setAll` and only
 * mutated in-place. Previously, `supabaseResponse` was recreated inside `setAll`
 * via `NextResponse.next({ request })`, which forwarded all accumulated request
 * cookies into the new response on every call — causing cookie duplication and
 * HTTP 431 "Request Header Fields Too Large" errors.
 *
 * This is the canonical pattern from the official Supabase SSR documentation.
 */
export const createClient = (request: NextRequest) => {
  // Create the response ONCE — never recreate it inside setAll
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      encode: "tokens-only",
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        // Mutate the request so downstream handlers see updated cookies
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        // Mutate the EXISTING response in-place — do NOT call NextResponse.next() again
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
        Object.entries(headers).forEach(([key, value]) =>
          supabaseResponse.headers.set(key, value)
        );
      },
    },
  });

  return { supabase, response: supabaseResponse };
};
