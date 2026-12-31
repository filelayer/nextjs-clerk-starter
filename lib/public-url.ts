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
