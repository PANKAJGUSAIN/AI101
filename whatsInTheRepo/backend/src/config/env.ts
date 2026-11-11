import "dotenv/config";

const port = Number(process.env.PORT ?? 5000);
const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:5173";
const supabaseUrl = process.env.SUPABASE_URL?.trim();
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY?.trim();
const geminiApiKey = process.env.GEMINI_API_KEY?.trim();

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

try {
  new URL(frontendUrl);
} catch {
  throw new Error("FRONTEND_URL must be a valid URL.");
}

export const config = {
  port,
  frontendUrl,
  supabaseUrl,
  supabaseSecretKey,
  geminiApiKey,
};
