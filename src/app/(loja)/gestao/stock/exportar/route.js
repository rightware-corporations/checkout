import { seller } from "@/backend/identity/session";
import { db } from "@/backend/persistence/sqlite";
import { uniqueExportParams } from "@/backend/reporting/export-params.mjs";
import { parseStockFilters, stockBoard, productHistory, movementsLog } from "@/backend/inventory/board.mjs";
import { csvCell } from "@/backend/reporting/csv.mjs";
import { completeMovementRows, globalMovementExportLimit, productMovementExportLimit } from "@/backend/inventory/export-limit.mjs";

export const dynamic = "force-dynamic";
const csv = rows => "﻿" + rows.map(r => r.map(csvCell).join(";")).join("\r\n") + "\r\n";
export async function GET(request) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (!(await seller())) return new Response(null, { status: 401, headers });
  const { params, error: queryError } = uniqueExportParams(new URL(request.url).searchParams);
  if (queryError) return new Response(queryError, { status: 400, headers });
  const { filters, error } = parseStockFilters(params);
  if (error || !["saldos", "movimentos"].includes(params.tipo)) return new Response(error || "Tipo inválido.", { status: 400, headers });
  const conn = db();
  const tooMany = limit => new Response(`A exportação excede ${limit} movimentos. Reduz o intervalo de datas e tenta novamente. Nenhum CSV parcial foi gerado.`, { status: 422, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  let rows, name = "orderx-inventario-" + params.tipo;
  if (params.tipo === "saldos") {
    rows = [["Produto", "Estado", "Reservas", "Físico", "Reservado", "Disponível", "Situação", "Entradas", "Saídas", "Propostas pendentes"],
      ...stockBoard(conn, filters).rows.map(p => [p.name, p.state === "active" ? "Activo" : "Arquivado", p.managed ? "Activas" : "Modo manual", p.physical ?? "", p.physical === null ? "" : p.reserved, p.available ?? "", p.situation, (p.period?.entries ?? 0) + (p.period?.opening ?? 0), p.period?.exits ?? 0, p.pending])];
  } else if (params.produto) {
    const h = productHistory(conn, params.produto, filters, { limit: productMovementExportLimit });
    if (!h) return new Response("Produto inexistente.", { status: 404, headers });
    const complete = completeMovementRows(h.rows, productMovementExportLimit, h.truncated);
    if (!complete) return tooMany(productMovementExportLimit);
    rows = [["Data (Maputo)", "Produto", "Tipo", "Variação", "Saldo", "Motivo", "Proposta de"], ...complete.map(m => [m.localTime, h.product.name, m.kind === "opening" ? "Saldo inicial" : m.delta > 0 ? "Entrada" : "Saída", m.delta, m.balance, m.reason, m.proposedBy ?? ""])];
  } else {
    const complete = completeMovementRows(movementsLog(conn, filters, globalMovementExportLimit + 1), globalMovementExportLimit);
    if (!complete) return tooMany(globalMovementExportLimit);
    rows = [["Data (Maputo)", "Produto", "Tipo", "Variação", "Saldo", "Motivo"], ...complete.map(m => [m.localTime, m.name, m.kind === "opening" ? "Saldo inicial" : m.delta > 0 ? "Entrada" : "Saída", m.delta, m.balance, m.reason])];
  }
  for (const k of ["de", "ate"]) if (filters[k]) name += "-" + filters[k];
  return new Response(csv(rows), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` } });
}
