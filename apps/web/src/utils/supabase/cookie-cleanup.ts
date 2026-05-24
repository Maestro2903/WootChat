import type { NextRequest, NextResponse } from 'next/server';

/**
 * Supabase cookie chunk cleanup utility.
 *
 * WHY THIS EXISTS:
 * @supabase/ssr splits large JWT tokens into 3180-byte chunks named:
 *   sb-<project>-auth-token.0
 *   sb-<project>-auth-token.1
 *   ...
 *   sb-<project>-auth-token.N   ← can be 14+ chunks for large JWTs
 *
 * When the token is refreshed, @supabase/ssr writes new chunks and
 * removes OLD ones — but only the ones it KNOWS about from the current
 * request's cookie header. If the browser sends stale orphan chunks
 * from a previous session (e.g. after a sign-in that produced more
 * chunks than the current session), those orphans are never deleted.
 *
 * Over multiple sign-in/refresh cycles, orphan chunks accumulate until
 * the total cookie header size exceeds Node.js's 8KB (or 64KB) limit,
 * causing HTTP 431 "Request Header Fields Too Large".
 *
 * FIX:
 * On every middleware invocation, check the total cookie header size.
 * If it exceeds COOKIE_SIZE_WARN_BYTES, scan for sb-* chunks and
 * expire any orphan chunk whose index is beyond the current valid set.
 */

const COOKIE_SIZE_WARN_BYTES = 6144; // 6 KB — start cleaning above this
const SB_AUTH_TOKEN_REGEX = /^(sb-[^.]+)-auth-token(?:\.(\d+))?$/;

interface ChunkMap {
  base: string;          // e.g. "sb-wkmqzkalhsdofllyfhmi-auth-token"
  chunks: Map<number, string>; // index → value (index -1 = unchunked)
}

/**
 * Parse all sb-*-auth-token[.N] cookies from the request into ChunkMaps.
 */
function parseAuthCookieChunks(request: NextRequest): Map<string, ChunkMap> {
  const map = new Map<string, ChunkMap>();

  for (const cookie of request.cookies.getAll()) {
    const m = cookie.name.match(SB_AUTH_TOKEN_REGEX);
    if (!m) continue;

    const base = `${m[1]}-auth-token`;
    const idx = m[2] !== undefined ? parseInt(m[2], 10) : -1;

    if (!map.has(base)) {
      map.set(base, { base, chunks: new Map() });
    }
    map.get(base)!.chunks.set(idx, cookie.value);
  }

  return map;
}

/**
 * Returns true if a chunk map represents a valid, contiguous session
 * (either a single unchunked value, or chunks 0..N with no gaps).
 */
function isValidChunkSet(chunkMap: ChunkMap): boolean {
  const { chunks } = chunkMap;
  if (chunks.size === 0) return false;
  if (chunks.has(-1)) return true; // single unchunked cookie — valid

  // Must be contiguous: 0, 1, 2, ... N
  const maxIdx = Math.max(...chunks.keys());
  for (let i = 0; i <= maxIdx; i++) {
    if (!chunks.has(i)) return false;
  }
  return true;
}

/**
 * Expire orphan Supabase auth-token cookies on the response.
 *
 * Called from middleware when cookie header size is too large.
 * Only expires cookies that are part of BROKEN (non-contiguous) chunk sets
 * or chunks beyond the valid range of a current set.
 *
 * Returns the number of cookies expired.
 */
export function purgeOrphanCookies(
  request: NextRequest,
  response: NextResponse,
): number {
  const cookieHeader = request.headers.get('cookie') ?? '';
  const sizeBytes = new TextEncoder().encode(cookieHeader).length;

  if (sizeBytes < COOKIE_SIZE_WARN_BYTES) return 0;

  const chunkMaps = parseAuthCookieChunks(request);
  let expired = 0;

  for (const [base, chunkMap] of chunkMaps) {
    const { chunks } = chunkMap;

    if (isValidChunkSet(chunkMap)) {
      // Valid set — only expire chunks BEYOND the valid range
      if (!chunks.has(-1)) {
        const maxIdx = Math.max(...chunks.keys());
        // Check for extra high-indexed orphan chunks (from old larger sessions)
        for (const idx of chunks.keys()) {
          if (idx > maxIdx) {
            expireCookie(response, `${base}.${idx}`);
            expired++;
          }
        }
      }
    } else {
      // Broken/orphan chunk set — expire all of them
      if (chunks.has(-1)) {
        expireCookie(response, base);
        expired++;
      }
      for (const idx of chunks.keys()) {
        if (idx >= 0) {
          expireCookie(response, `${base}.${idx}`);
          expired++;
        }
      }
    }
  }

  // Also blast any sb-* chunk with index >= 10 unconditionally
  // (a valid JWT should never need more than ~8 chunks)
  for (const cookie of request.cookies.getAll()) {
    const m = cookie.name.match(SB_AUTH_TOKEN_REGEX);
    if (!m || m[2] === undefined) continue;
    const idx = parseInt(m[2], 10);
    if (idx >= 10) {
      expireCookie(response, cookie.name);
      expired++;
    }
  }

  if (expired > 0) {
    console.warn(
      `[CookieCleanup] 🧹 Expired ${expired} orphan Supabase cookies. ` +
      `Cookie header was ${sizeBytes} bytes.`
    );
  }

  return expired;
}

function expireCookie(response: NextResponse, name: string) {
  response.cookies.set(name, '', {
    path: '/',
    maxAge: 0,
    expires: new Date(0),
    httpOnly: true,
    sameSite: 'lax',
  });
}

/**
 * Count total sb-* cookie chunks in the request.
 * Useful for logging.
 */
export function countSupabaseCookies(request: NextRequest): number {
  return request.cookies.getAll().filter(c => c.name.startsWith('sb-')).length;
}
