// Reject ambiguous query strings before converting them to a filter object.
export function uniqueExportParams(searchParams) {
  const seen = new Set();
  for (const key of searchParams.keys()) {
    if (seen.has(key)) return { error: 'Filtro repetido ou inválido.' };
    seen.add(key);
  }
  return { params: Object.fromEntries(searchParams) };
}
