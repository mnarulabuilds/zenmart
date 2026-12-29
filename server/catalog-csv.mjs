import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import { check, RequestError } from "./errors.mjs";

const columns = ["id","name","description","category","image","alt","sku","label","price","stock","extraVariants"];
export function exportCsv(products) {
  const rows = products.map(p => {
    const [first, ...rest] = p.variants;
    return { ...p, ...first, extraVariants: rest.length ? JSON.stringify(rest) : "" };
  });
  return stringify(rows, { columns, header: true, escape_formulas: true, record_delimiter: "windows" });
}

export function readCsv(csv) {
  check(typeof csv === "string" && csv.length <= 2000000, "CSV must be under 2 MB.");
  let entries;
  try {
    entries = parse(csv, { bom: true, skip_empty_lines: true, max_record_size: 50000, to: 502 });
  } catch (error) {
    throw new RequestError(400, "Malformed CSV near line " + (error.lines ?? 1) + ".");
  }
  const header = entries.shift();
  check(JSON.stringify(header) === JSON.stringify(columns), "Use the header from the CSV export.");
  check(entries.length && entries.length <= 500, "Import between 1 and 500 products at a time.");
  return entries.map((values, index) => {
    const row = Object.fromEntries(columns.map((key, i) => [key, values[i].replace(/^'(?=[=+@\-\t\r])/, "")]));
    try {
      const rest = row.extraVariants ? JSON.parse(row.extraVariants) : [];
      if (!Array.isArray(rest)) throw new Error();
      row.variants = [{ sku: row.sku, label: row.label || "Default", price: row.price, stock: row.stock }, ...rest];
    } catch { row.error = "Invalid extraVariants JSON."; }
    return { ...row, row: index + 2 };
  });
}
