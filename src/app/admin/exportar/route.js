import { enabled, store, principal } from "@/backend/commercial/runtime";
import { report } from "@/backend/commercial/desk.mjs";
import { serializeCsv } from "@/backend/reporting/csv.mjs";
export async function GET(req) {
  const a = enabled() ? await principal() : null;
  const headers = { "Cache-Control": "private, no-store" };
  if (a?.role !== "admin") return new Response(null, { status: 403, headers });
  const params = new URL(req.url).searchParams;
  if (
    [...params].length !== 1 ||
    !["7", "30", "90"].includes(params.get("dias"))
  )
    return new Response(null, { status: 400, headers });
  const rows = report(store(), a, Number(params.get("dias")));
  return new Response(
    serializeCsv([
      ["Dia (Maputo)", "Adesões", "Pagamentos sem DEMO", "Valor MT"],
      ...rows.map((r) => [
        r.d,
        r.shops,
        r.payments,
        (r.amount / 100).toFixed(2).replace(".", ","),
      ]),
    ]),
    {
      headers: {
        ...headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": "attachment; filename=orderx-recebimentos.csv",
      },
    },
  );
}
