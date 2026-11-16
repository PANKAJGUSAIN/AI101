import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

function createAuth() {
  if (!url || !key?.startsWith("sb_publishable_")) {
    return null;
  }

  try {
    return createClient(url, key, {
      auth: { flowType: "pkce", detectSessionInUrl: false },
    }).auth;
  } catch {
    return null;
  }
}

export const auth = createAuth();

export async function startGoogleSignIn() {
  if (!auth) {
    throw new Error("Google sign-in is unavailable.");
  }

  const { error } = await auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: new URL("/auth/callback", window.location.origin).href },
  });

  if (error) {
    throw error;
  }
}

export async function finishGoogleSignIn(location: URL) {
  const code = location.searchParams.get("code");

  if (!auth || !code || location.searchParams.has("error")) {
    return false;
  }

  try {
    const { data, error } = await auth.exchangeCodeForSession(code);

    return !error && !!data.session;
  } catch {
    return false;
  }
}
