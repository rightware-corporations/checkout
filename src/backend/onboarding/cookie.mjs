// Administrator session cookie: distinct name, strict same-site, never shared with owner/team.
export const ADMIN_COOKIE = "orderx_admin";
export const adminCookieOptions = (production = process.env.NODE_ENV === "production") =>
  ({ httpOnly: true, sameSite: "strict", secure: production, path: "/", maxAge: 7200 });
