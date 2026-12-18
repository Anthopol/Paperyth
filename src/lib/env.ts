/**
 * Typed access to environment variables. Values are read lazily so that a
 * build without secrets still succeeds; a missing required value throws only
 * when the code that needs it runs.
 */

function read(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

export function requireEnv(name: string): string {
  const v = read(name);
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}

export const env = {
  appUrl: () => read("NEXT_PUBLIC_APP_URL") ?? "http://localhost:3000",
  supabaseUrl: () => requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseAnonKey: () => requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  supabaseServiceKey: () => requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
  keepaliveSecret: () => read("KEEPALIVE_SECRET"),
  /** Pepper for hashing admin email codes and recovery codes (falls back to the service key). */
  codeSecret: () => read("CODE_SECRET") ?? requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
  openalexKey: () => read("OPENALEX_API_KEY"),
  coreKey: () => read("CORE_API_KEY"),
  groqKey: () => read("GROQ_API_KEY"),
  groqModel: () => read("GROQ_MODEL"),
  groqWhisperModel: () => read("GROQ_WHISPER_MODEL") ?? "whisper-large-v3-turbo",
  geminiKey: () => read("GEMINI_API_KEY"),
  geminiModel: () => read("GEMINI_MODEL"),
  openrouterKey: () => read("OPENROUTER_API_KEY"),
  openrouterModels: () =>
    (read("OPENROUTER_MODELS") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  anthropicKey: () => read("ANTHROPIC_API_KEY"),
  anthropicModel: () => read("ANTHROPIC_MODEL"),
  openaiKey: () => read("OPENAI_API_KEY"),
  openaiModel: () => read("OPENAI_MODEL"),
  paystackSecret: () => read("PAYSTACK_SECRET_KEY"),
  smtpHost: () => read("SMTP_HOST") ?? "smtp.gmail.com",
  smtpPort: () => Number(read("SMTP_PORT") ?? 465),
  smtpUser: () => read("SMTP_USER"),
  smtpPass: () => read("SMTP_PASS"),
  emailFromName: () => read("EMAIL_FROM_NAME") ?? "Paperyth",
  adminBootstrapEmail: () => read("ADMIN_BOOTSTRAP_EMAIL")?.toLowerCase(),
};
