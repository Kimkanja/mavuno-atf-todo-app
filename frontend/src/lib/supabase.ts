import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

function validateSupabaseEnv(url: string, anonKey: string): string | null {
  if (!url || !anonKey) {
    return 'Supabase environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) are not configured.';
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'VITE_SUPABASE_URL must use http:// or https://.';
    }
  } catch {
    return 'VITE_SUPABASE_URL is not a valid URL.';
  }

  return null;
}

export const supabaseConfigError = validateSupabaseEnv(supabaseUrl, supabaseAnonKey);
export const isSupabaseConfigured = supabaseConfigError === null;

let cachedClient: SupabaseClient | null = null;

/**
 * Returns a singleton Supabase browser client configured for persistent,
 * auto-refreshing sessions. Throws a safe error if env vars are missing.
 */
export function getSupabaseClient(): SupabaseClient {
  if (supabaseConfigError) {
    throw new Error(supabaseConfigError);
  }

  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'mavuno_atf_supabase_auth',
      },
    });
  }

  return cachedClient;
}
