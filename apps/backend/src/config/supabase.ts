import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';

/**
 * Supabase ADMIN client (service role)
 *
 * Use ONLY on the server side for operations that bypass RLS:
 *   - Webhook ingestion
 *   - Worker-side writes
 *   - Admin operations
 *
 * NEVER expose this client or its key to the frontend.
 *
 * Returns null if SUPABASE_SERVICE_ROLE_KEY is not set,
 * allowing the system to operate without Supabase during early migration.
 */
let _adminClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    return null;
  }
  if (!_adminClient) {
    _adminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return _adminClient;
}
