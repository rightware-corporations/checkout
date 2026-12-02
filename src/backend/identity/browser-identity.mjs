// RC03-A02: end every identity this browser holds (owner, team, admin) safely.
// Each server-side revocation runs independently (one failure does not skip the others) and the
// cookies are ALWAYS removed from the browser, even when a revocation throws. The result says
// whether every server-side revocation was confirmed, so callers never report a false success.
export const IDENTITY_COOKIES = Object.freeze(["seller", "orderx_team", "orderx_admin"]);

export function endBrowserIdentities(jar, revokers) {
  let complete = true;
  try {
    for (const name of IDENTITY_COOKIES) {
      const token = jar.get(name)?.value;
      if (!token) continue;
      try { revokers[name](token); }
      catch { complete = false; }
    }
  } catch { complete = false; }
  finally {
    for (const name of IDENTITY_COOKIES) {
      try { jar.delete(name); } catch { complete = false; }
    }
  }
  return { complete };
}
