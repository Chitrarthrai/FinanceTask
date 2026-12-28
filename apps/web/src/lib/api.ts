import { createApiClient } from "@financetask/api";

export const api = createApiClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);

// Public on purpose; the guard_demo_user trigger protects the account server-side.
export const demo = { email: import.meta.env.VITE_DEMO_EMAIL, password: import.meta.env.VITE_DEMO_PASSWORD };
