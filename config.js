// Paste your Supabase keys here (Supabase > Project Settings > API).
// Leave them empty and the site runs the demo version instead.
// The anon key is meant to be public; your data is protected by the RLS rules in schema.sql.
// Never put the service_role key (or the VAPID private key) here.
window.MUKWANO_CONFIG = {
  SUPABASE_URL: "https://xbakrhtqcgrvvhcygkyx.supabase.co",       // e.g. "https://abcdxyz.supabase.co"
  SUPABASE_ANON_KEY: "sb_publishable_HNAEGu2UmiT80AbIEAR1xA_RA56ewLT",  // the long "anon public" key
  // Push alerts: the PUBLIC half of the VAPID key pair (the private half lives only in the notify Edge Function secrets)
  VAPID_PUBLIC_KEY: "BKkT0gAce8nt1fL3Kyog_KTZJTROaz3ts3EKEAwDH9wea-1A7PyqnPWrKzRnOmksoB7aXK51cX7KM3oJ0cm14oU",
  // Cloudflare Web Analytics (optional, anonymous). Paste the token from Cloudflare > Web Analytics, or leave empty for none.
  CF_ANALYTICS_TOKEN: ""
};
