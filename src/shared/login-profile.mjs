// Public navigation only. This selection never grants a role or a session.
const profiles = Object.freeze({ proprietario: "owner", colaborador: "team", administrador: "admin" });
export function resolveLoginProfile(value) {
  return typeof value === "string" && Object.hasOwn(profiles, value) ? profiles[value] : "owner";
}
export function ownerAccessMode(configured, legacySecretPresent) {
  return configured ? "account" : legacySecretPresent ? "legacy" : "enrollment";
}
