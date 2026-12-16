import "server-only";
// Disabled unless an approved private HTTPS delivery provider is explicitly configured.
// No test or build invokes the external provider.
function configuration() {
  if (process.env.ORDERX_RECOVERY_ENABLED !== "1") return null;
  const url = process.env.ORDERX_RECOVERY_DELIVERY_URL;
  const secret = process.env.ORDERX_RECOVERY_DELIVERY_SECRET;
  if (!url || !secret || secret.length < 24) return null;
  try {
    const endpoint = new URL(url);
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.hash) return null;
    return {endpoint, secret};
  } catch { return null; }
}
export function recoveryEnabled() { return !!configuration(); }
export async function deliverRecovery(message) {
  const config = configuration();
  if (!config) throw Error("Recovery delivery unavailable");
  const response = await fetch(config.endpoint, {
    method: "POST", redirect: "error", cache: "no-store",
    signal: AbortSignal.timeout(8000),
    headers: {"content-type":"application/json", authorization:"Bearer " + config.secret},
    body: JSON.stringify(message),
  });
  if (!response.ok) throw Error("Recovery delivery unavailable");
}
