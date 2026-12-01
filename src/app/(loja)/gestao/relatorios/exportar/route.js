import { seller } from "@/backend/identity/session";
import { db } from "@/backend/persistence/sqlite";
import { uniqueExportParams } from "@/backend/reporting/export-params.mjs";
import { parseReportParams } from "@/backend/reporting/analytics.mjs";
import { reportCsv, CSV_SECTIONS } from "@/backend/reporting/analytics-csv.mjs";

export const dynamic = "force-dynamic";
export async function GET(request) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (!(await seller())) return new Response(null, { status: 401, headers });
  const { params, error: queryError } = uniqueExportParams(new URL(request.url).searchParams);
  if (queryError) return new Response(queryError, { status: 400, headers });
  const section = CSV_SECTIONS.includes(params.secao) ? params.secao : null;
  const parsed = parseReportParams(params);
  if (!section || parsed.error) return new Response(parsed.error || "Secção inválida.", { status: 400, headers });
  const name = `orderx-relatorio-${section}${parsed.filters.de ? "-" + parsed.filters.de : ""}${parsed.filters.ate ? "-" + parsed.filters.ate : ""}.csv`;
  return new Response(reportCsv(db(), parsed.filters, parsed.agrupar, section), {
    headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` },
  });
}
