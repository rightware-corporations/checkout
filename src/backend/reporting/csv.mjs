export function csvCell(value) {
  if (typeof value === "number" && Number.isFinite(value)) return '"' + String(value) + '"';
  let cell = String(value ?? "").replace(/[\u0000-\u001f\u007f]/g," ");
  // A visible text prefix also survives spreadsheets stripping surrounding quotes.
  if (/^[\s\p{Cf}]*[=+@-]/u.test(cell.normalize("NFKC"))) cell = "Texto: " + cell;
  return '"' + cell.replaceAll('"','""') + '"';
}

export function ordersCsv(rows) {
  const lines = [["Referência","Cliente","Telefone","Produto","Quantidade","Total (MT)","Província","Cidade","Estado","Data (Maputo)"].map(csvCell).join(";")];
  for (const r of rows) {
    const amount = (r.total / 100).toFixed(2).replace(".",",");
    lines.push([r.ref,r.name,r.phone,r.title,r.qty,amount,r.province,r.city,r.state,r.localTime].map(csvCell).join(";"));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
