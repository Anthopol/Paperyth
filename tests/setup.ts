import { afterEach, vi } from "vitest";
import { state } from "./helpers/state";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
process.env.GROQ_API_KEY = "test-groq";
process.env.GROQ_MODEL = "groq-test-model";
process.env.GEMINI_API_KEY = "test-gemini";
process.env.GEMINI_MODEL = "gemini-test-model";
process.env.OPENROUTER_API_KEY = "test-or";
process.env.OPENROUTER_MODELS = "or-model-a:free,or-model-b:free";
process.env.OPENALEX_API_KEY = "test-openalex";
process.env.CORE_API_KEY = "test-core";
process.env.PAYSTACK_SECRET_KEY = "sk_test_paperyth";
process.env.KEEPALIVE_SECRET = "keepalive-secret";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => state.admin }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.user }));

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request) => {
  throw new Error(`Tests must not hit the network: ${String(input)}`);
}) as typeof fetch;

afterEach(() => {
  globalThis.fetch = (async (input: string | URL | Request) => {
    throw new Error(`Tests must not hit the network: ${String(input)}`);
  }) as typeof fetch;
  void realFetch;
});
