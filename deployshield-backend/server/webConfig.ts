export function readWebConfig(env=process.env) {
  return {url:env.SUPABASE_URL?.trim().replace(/\/$/,''),publishableKey:env.SUPABASE_PUBLISHABLE_KEY?.trim()};
}
