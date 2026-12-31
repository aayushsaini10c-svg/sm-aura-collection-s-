import { createClient } from '@supabase/supabase-js';
import type { CustomerProfile } from '../types';

export const SUPABASE_PROJECT_ID = 'uhfhmjzoctmowrgylckv';

const env = import.meta.env as Record<string, string | undefined>;
const supabaseUrl =
  env.VITE_SUPABASE_URL?.trim() || `https://${SUPABASE_PROJECT_ID}.supabase.co`;
const supabasePublishableKey =
  env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  'sb_publishable_APCDRP59QywlkrKBCLEujw_Ei0yVsN4';

// Firebase Auth manages user sessions; disable Supabase local auth persistence.
export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

export interface SupabaseErrorLike {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

export function formatSupabaseError(error: SupabaseErrorLike | unknown): string {
  const err = (error ?? {}) as SupabaseErrorLike;
  const code = err.code ?? '';
  const msg = err.message ?? (error instanceof Error ? error.message : String(error));

  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('Could not find the table') ||
    msg.includes('does not exist')
  ) {
    return `Supabase table not set up yet. Open SQL Editor in project ${SUPABASE_PROJECT_ID} and run supabase/schema.sql.`;
  }
  if (code === '42501' || msg.toLowerCase().includes('row-level security')) {
    return `Supabase row-level security blocked this insert. Run supabase/schema.sql in project ${SUPABASE_PROJECT_ID} to apply the policies.`;
  }
  if (code === '23514' || msg.toLowerCase().includes('violates check constraint')) {
    return 'Please double-check your name, phone number, email, date, and time slot.';
  }
  if (msg.toLowerCase().includes('invalid api key') || code === 'PGRST301') {
    return 'Supabase API key was rejected. Please verify the publishable key for your project.';
  }
  if (msg.toLowerCase().includes('failed to fetch') || msg.toLowerCase().includes('network')) {
    return 'Could not reach Supabase right now. Please check your internet connection and try again.';
  }
  return msg || 'Could not save to Supabase. Please try again.';
}

/**
 * Syncs a customer profile row into Supabase `public.customer_profiles`.
 * Never throws on duplicate `firebase_uid` (PostgreSQL code 23505) because
 * public SELECT/UPDATE are intentionally locked down by RLS.
 */
export async function syncCustomerProfileToSupabase(
  profile: CustomerProfile,
): Promise<{ ok: boolean; warning?: string }> {
  const cleanPhone = (profile.phone ?? '').replace(/[^0-9+\-\s]/g, '').trim().slice(0, 20);
  const { error } = await supabase.from('customer_profiles').insert({
    firebase_uid: profile.uid.slice(0, 128),
    full_name: profile.fullName.trim().slice(0, 80) || 'Customer',
    email: profile.email.trim().toLowerCase().slice(0, 120),
    phone: cleanPhone,
    auth_provider: profile.authProvider === 'google' ? 'google' : 'password',
    created_at: profile.createdAt || new Date().toISOString(),
    updated_at: profile.updatedAt || new Date().toISOString(),
  });

  if (!error || error.code === '23505') {
    return { ok: true };
  }
  return { ok: false, warning: formatSupabaseError(error) };
}
