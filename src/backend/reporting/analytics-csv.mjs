import { csvCell } from "./csv.mjs";
import { salesSummary, salesTimeline, salesByProduct, salesByProvince, deliveryIndicators, inventoryMovements } from "./analytics.mjs";
import { readSnapshot } from "../persistence/read-snapshot.mjs";

const mt = cents => (cents / 100).toFixed(2).replace(".", ",");
const amountCols = ["Encomendas", "Unidades", "Encomendado (MT)", "Cancelado (MT)", "Entregue (MT)"];
const amounts = r => [r.orders, r.units, mt(r.ordered), mt(r.cancelled), mt(r.delivered)];
export const CSV_SECTIONS = Object.freeze(["resumo", "periodo", "produtos", "provincias", "entregas", "inventario"]);

export function reportCsv(conn, filters, agrupar, section) {
  if (!CSV_SECTIONS.includes(section)) throw new RangeError("Invalid report CSV section");
  const rows = readSnapshot(conn, () => sectionRows(conn, filters, agrupar, section));
  return "\uFEFF" + rows.map(line => line.map(csvCell).join(";")).join("\r\n") + "\r\n";
}

function sectionRows(conn, filters, agrupar, section) {
  switch (section) {
    case "resumo": {
      const s = salesSummary(conn, filters);
      return [["Indicador", "Valor"],
        ["Encomendas", s.orders], ["Encomendado (MT)", mt(s.ordered)], ["Cancelado (MT)", mt(s.cancelled)],
        ["Entregue (MT)", mt(s.delivered)], ["Entregue e conciliado (MT)", mt(s.settled)],
        ["Entregue por conciliar (MT)", mt(s.unreconciled)], ["Declarado em conferência (MT)", mt(s.declared)],
        ["Encomendas com divergência", s.divergenceOrders]];
    }
    case "periodo":
      return [["Período", ...amountCols], ...salesTimeline(conn, filters, agrupar).map(x => [x.period, ...amounts(x)])];
    case "produtos":
      return [["Produto", "Links", ...amountCols], ...salesByProduct(conn, filters).map(x => [x.name, x.links, ...amounts(x)])];
    case "provincias":
      return [["Província", "Cidades", ...amountCols], ...salesByProvince(conn, filters).map(x => [x.province, x.cities, ...amounts(x)])];
    case "entregas": {
      const d = deliveryIndicators(conn, filters);
      return [["Indicador", "Valor"], ...Object.entries(d.stages).map(([k, v]) => ["Etapa: " + k, v]),
        ...Object.entries(d.events).map(([k, v]) => ["Evento de custódia: " + k, v])];
    }
    case "inventario":
      return [["Produto", "Saldo inicial registado", "Entradas", "Saídas", "Movimentos", "Saldo actual"],
        ...inventoryMovements(conn, filters).products.map(x => [x.name, x.opening, x.entries, x.exits, x.movements, x.balance])];
  }
}
