/**
 * Browser Supabase client — singleton wrapper.
 *
 * CRITICAL: Do NOT call createBrowserClient() directly in components or pages.
 * Every call to createBrowserClient() spawns an independent autoRefreshToken
 * timer that writes new chunked sb-*-auth-token cookies. Multiple timers
 * racing to write cookies is the root cause of HTTP 431 "Request Header
 * Fields Too Large" errors.
 *
 * This module re-exports the singleton from browser-singleton.ts so existing
 * imports of `createClient` continue to work after the refactor.
 */
export { getBrowserClient as createClient } from './browser-singleton';
