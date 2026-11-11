import { createClient } from "@supabase/supabase-js";

import { config } from "./env";

if (!config.supabaseUrl) {
  throw new Error("SUPABASE_URL is required to initialize Supabase.");
}

if (!config.supabaseSecretKey) {
  throw new Error("SUPABASE_SECRET_KEY is required to initialize Supabase.");
}

export const supabase = createClient(config.supabaseUrl, config.supabaseSecretKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
