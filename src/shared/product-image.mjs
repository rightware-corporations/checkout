export function validProductImage(value) {
  if (typeof value !== "string" || value.length > 1500) return false;
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password;
}
