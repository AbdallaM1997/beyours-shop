/** True when the public Supabase env vars are set (they are inlined into the browser bundle). */
export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

/** Phone (SMS) login is off until an SMS provider is set up in Supabase → Authentication → Sign In / Providers → Phone. */
export function isPhoneLoginEnabled() {
  return process.env.NEXT_PUBLIC_PHONE_LOGIN_ENABLED === "true";
}
