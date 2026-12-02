export function csvCell(value) {
  if (typeof value === "number" && Number.isFinite(value)) return '"' + String(value) + '"';
  let cell = String(value ?? "").replace(/[\u0000-\u001f\u007f]/g," ");
  // A visible text prefix also survives spreadsheets stripping surrounding quotes.
  if (/^[\s\p{Cf}]*[=+@-]/u.test(cell.normalize("NFKC"))) cell = "Texto: " + cell;
  return '"' + cell.replaceAll('"','""') + '"';
}

// Accept iterable rows so order exports can consume the SQLite iterator once.
export function serializeCsv(rows) {
  const lines = [];
  for (const row of rows) lines.push(row.map(csvCell).join(";"));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

function* orderRows(rows) {
  yield ["Referência","Cliente","Telefone","Produto","Quantidade","Total (MT)","Província","Cidade","Estado","Data (Maputo)"];
  for (const r of rows) {
    const amount = (r.total / 100).toFixed(2).replace(".",",");
    yield [r.ref,r.name,r.phone,r.title,r.qty,amount,r.province,r.city,r.state,r.localTime];
  }
}

export function ordersCsv(rows) {
  return serializeCsv(orderRows(rows));
}
