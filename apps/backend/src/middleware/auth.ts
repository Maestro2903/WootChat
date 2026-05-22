import { Request, Response, NextFunction } from 'express';
import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env';

declare global {
  namespace Express {
    interface Request {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      user?: any;
    }
  }
}

// Lazy singleton — only instantiated when a real Supabase URL is configured.
// Falls back to null safely when running without Supabase (local dev, no keys set).
let _supabase: ReturnType<typeof createClient> | null = null;

function getSupabaseClient() {
  if (!env.supabaseUrl || !env.supabasePublishableKey) {
    return null;
  }
  if (!_supabase) {
    _supabase = createClient(env.supabaseUrl, env.supabasePublishableKey, {
      auth: { persistSession: false },
    });
  }
  return _supabase;
}

/**
 * OPTIONAL AUTH MIDDLEWARE
 *
 * Attempts to verify the Supabase JWT from the Authorization header.
 * Attaches `req.user` if valid.
 *
 * DOES NOT block the request if:
 *   - No Authorization header is present (anonymous/local dev)
 *   - Supabase env vars are not configured
 *   - Token is expired or invalid (logs warning, proceeds)
 *
 * This ensures full backward compatibility during the migration period.
 * Switch individual routes to `requireAuth` when ready to enforce.
 */
export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return next();
    }

    const token = authHeader.split(' ')[1];
    if (!token) return next();

    const supabase = getSupabaseClient();
    if (!supabase) {
      // Supabase not configured — silently skip
      return next();
    }

    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data.user) {
      console.warn(`[Auth] Invalid/expired JWT: ${error?.message ?? 'no user'}`);
      return next();
    }

    req.user = data.user;
    console.debug(`[Auth] Authenticated: ${data.user.email ?? data.user.id}`);
  } catch (err) {
    // Never crash the request — optional auth must be fault-tolerant
    console.error('[Auth] optionalAuth middleware error:', err);
  }
  next();
}

/**
 * STRICT AUTH MIDDLEWARE
 *
 * Rejects request with 401 if req.user is not populated.
 * Apply AFTER optionalAuth to specific routes that require authentication.
 *
 * Usage in routes:
 *   router.post('/sensitive-endpoint', requireAuth, async (req, res) => { ... });
 */
export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: 'Unauthorized: valid authentication required.',
    });
    return;
  }
  next();
}
