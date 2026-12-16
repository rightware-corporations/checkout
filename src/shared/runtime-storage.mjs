// The local SQLite adapter requires a persistent, writable filesystem.
// Vercel Functions do not provide one. Never fall back to /tmp or an empty DB.
export function localStorageUnavailable(env=process.env) {
  return env.ORDERX_COMMERCIAL === "1" || env.VERCEL === "1" || env.ORDERX_VERCEL_PREVIEW_ONLY === "1";
}
export const storageUnavailableMessage = "A base de dados persistente ainda não está configurada neste ambiente. A autenticação e as operações comerciais estão temporariamente indisponíveis.";
