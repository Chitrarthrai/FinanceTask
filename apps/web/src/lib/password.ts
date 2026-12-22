export const PASSWORD_HINT = "At least 10 characters, and not your email";
/** For new passwords only: people with an older, shorter one can still sign in. */
export const passwordChecks = (password: string, email?: string | null) => [
  { label: "At least 10 characters", ok: password.length >= 10 },
  { label: "Not the same as your email", ok: password !== "" && password.trim().toLowerCase() !== email?.trim().toLowerCase() },
];
export const goodPassword = (password: string, email?: string | null) => passwordChecks(password, email).every((c) => c.ok);
