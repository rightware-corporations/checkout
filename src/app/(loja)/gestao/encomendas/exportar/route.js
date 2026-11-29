import { seller } from "@/backend/identity/session";
import { db } from "@/backend/persistence/sqlite";
import { orderReport, parseFilters } from "@/backend/reporting/orders.mjs";
import { ordersCsv } from "@/backend/reporting/csv.mjs";

export const dynamic = "force-dynamic";
export async function GET(request) {
  const headers = {"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
  if (!(await seller())) return new Response(null,{status:401,headers});
  const {filters,error} = parseFilters(new URL(request.url).searchParams);
  if (error) return new Response(error,{status:400,headers});
  const csv = ordersCsv(orderReport(db(),filters));
  return new Response(csv,{headers:{...headers,"Content-Type":"text/csv; charset=utf-8",
    "Content-Disposition":'attachment; filename="orderx-encomendas.csv"'}});
}
