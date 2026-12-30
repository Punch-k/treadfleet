// Supabase client for the hosted app. Demo mode (no VITE_SUPABASE_URL) never loads it.
// The publishable key is public by design: every table is protected by row-level security on the server.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const HOSTED = Boolean(url && key);

let client: SupabaseClient | null = null;
export function sb(): SupabaseClient {
  if (!HOSTED) throw new Error('Supabase is not configured (demo mode)');
  if (!client) client = createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  return client;
}
