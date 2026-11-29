import { csvCell } from "./csv.mjs";
import { fullReport } from "./analytics.mjs";

const mt = cents => (cents / 100).toFixed(2).replace(".", ",");
const amountCols = ["Encomendas", "Unidades", "Encomendado (MT)", "Cancelado (MT)", "Entregue (MT)"];
const amounts = r => [r.orders, r.units, mt(r.ordered), mt(r.cancelled), mt(r.delivered)];
export const CSV_SECTIONS = Object.freeze(["resumo", "periodo", "produtos", "provincias", "entregas", "inventario"]);

export function reportCsv(conn, filters, agrupar, section) {
  const r = fullReport(conn, filters, agrupar);
  const rows = {
    resumo: [["Indicador", "Valor"],
      ["Encomendas", r.summary.orders], ["Encomendado (MT)", mt(r.summary.ordered)], ["Cancelado (MT)", mt(r.summary.cancelled)],
      ["Entregue (MT)", mt(r.summary.delivered)], ["Entregue e conciliado (MT)", mt(r.summary.settled)],
      ["Entregue por conciliar (MT)", mt(r.summary.unreconciled)], ["Declarado em conferência (MT)", mt(r.summary.declared)],
      ["Encomendas com divergência", r.summary.divergenceOrders]],
    periodo: [["Período", ...amountCols], ...r.timeline.map(x => [x.period, ...amounts(x)])],
    produtos: [["Produto", "Links", ...amountCols], ...r.products.map(x => [x.name, x.links, ...amounts(x)])],
    provincias: [["Província", "Cidades", ...amountCols], ...r.provinces.map(x => [x.province, x.cities, ...amounts(x)])],
    entregas: [["Indicador", "Valor"], ...Object.entries(r.deliveries.stages).map(([k, v]) => ["Etapa: " + k, v]),
      ...Object.entries(r.deliveries.events).map(([k, v]) => ["Evento de custódia: " + k, v])],
    inventario: [["Produto", "Saldo inicial registado", "Entradas", "Saídas", "Movimentos", "Saldo actual"],
      ...r.inventory.products.map(x => [x.name, x.opening, x.entries, x.exits, x.movements, x.balance])],
  }[section];
  return "﻿" + rows.map(line => line.map(csvCell).join(";")).join("\r\n") + "\r\n";
}
