// Platform-owned domain only. Never read a merchant's form or request Host header.
export function domainVerificationMetadata(env=process.env) {
  if (env.ORDERX_COMMERCIAL !== "1" || env.VERCEL || env.ORDERX_DEMO === "1" || env.ORDERX_VERCEL_PREVIEW_ONLY === "1") return {};
  const domain=env.ORDERX_META_VERIFICATION_DOMAIN;
  const code=env.ORDERX_META_VERIFICATION_CODE;
  if (typeof domain !== "string" || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain) ||
      /(?:^|\.)(?:railway\.app|vercel\.app|localhost|example\.test)$/.test(domain) ||
      typeof code !== "string" || !/^[A-Za-z0-9_-]{10,128}$/.test(code)) return {};
  if (env.ORDERX_ORIGIN !== "https://" + domain) return {};
  return {other:{"facebook-domain-verification":code}};
}
