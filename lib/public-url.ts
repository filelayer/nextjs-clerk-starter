// The address people reach the app at, used in share links and to accept the browser's requests.
// FILELAYER_PUBLIC_URL when set; on Vercel, otherwise, the project's production domain
// (VERCEL_PROJECT_PRODUCTION_URL, which Vercel sets in every deployment, previews included);
// in a GitHub Codespace, the forwarded address of port 3000 (or PORT), which Codespaces builds
// from CODESPACE_NAME and GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN.
export function publicUrl(env: Record<string, string | undefined> = process.env) {
  if (env.FILELAYER_PUBLIC_URL) return env.FILELAYER_PUBLIC_URL;
  if (env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (env.CODESPACE_NAME && env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN) {
    return `https://${env.CODESPACE_NAME}-${env.PORT || "3000"}.${env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`;
  }
  return undefined;
}

// The origins whose pages may change files, besides publicUrl's own. In a GitHub Codespace the
// port forwarding hands the app every request with Origin http://localhost:3000 (seen on 31 December
// 2026), so that one origin is added there, and only there. The forwarded port is private: only the
// codespace's owner, signed in to GitHub, reaches it. Anything in FILELAYER_ALLOWED_ORIGINS is kept,
// because a list passed to filelayer() replaces that variable. Outside a Codespace this returns
// undefined and Filelayer reads the variable itself. A production start with a localhost origin in
// FILELAYER_ALLOWED_ORIGINS stops here.
export const CODESPACE_ORIGIN = "http://localhost:3000";

export function allowedOrigins(env: Record<string, string | undefined> = process.env): string[] | undefined {
  const listed = (env.FILELAYER_ALLOWED_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  if (env.NODE_ENV === "production") {
    const local = listed.filter((o) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(o));
    if (local.length) throw new Error(`FILELAYER_ALLOWED_ORIGINS has ${local.join(", ")}: a local origin is for development only.`);
    return undefined;
  }
  if (env.CODESPACE_NAME && env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN) return [...listed, CODESPACE_ORIGIN];
  return undefined;
}
