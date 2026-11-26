export type Dataset = { headers: string[]; rows: string[][] };

/** Parse RFC-4180-style CSV including quoted commas, escaped quotes and newlines. */
export function parseCsv(input: string): Dataset {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.length === 0) quoted = true;
    else if (ch === ",") {
      if (row.length >= 99) throw new Error("For this workspace, files are limited to 100 columns.");
      row.push(cell); cell = "";
    }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i += 1;
      row.push(cell); rows.push(row); row = []; cell = "";
      if (rows.length > 10_001) throw new Error("For this workspace, files are limited to 10,000 data rows.");
    } else cell += ch;
  }
  if (quoted) throw new Error("The CSV file has an unclosed quoted field.");
  if (cell.length || row.length || input.endsWith(",")) { row.push(cell); rows.push(row); }
  const populated = rows.filter((r) => r.some((v) => v.trim() !== ""));
  if (populated.length < 2) throw new Error("Add a header row and at least one data row.");
  const width = Math.max(...populated.map((r) => r.length));
  const sourceHeaders = populated[0]!;
  const headers = Array.from({ length: width }, (_, i) => sourceHeaders[i]?.trim() || `Column ${i + 1}`);
  const data = populated.slice(1).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
  if (headers.length > 100 || data.length > 10_000) throw new Error("For this workspace, files are limited to 100 columns and 10,000 rows.");
  return { headers, rows: data };
}

export function normalizeSheet(rows: unknown[][]): Dataset {
  if (rows.length > 10_001 || rows.some((row) => row.length > 100)) throw new Error("For this workspace, files are limited to 100 columns and 10,000 rows.");
  const populated = rows.map((r) => r.map((v) => v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? "" : String(v)))
    .filter((r) => r.some((v) => v.trim() !== ""));
  if (populated.length < 2) throw new Error("Add a header row and at least one data row.");
  const width = Math.max(...populated.map((r) => r.length));
  const headers = Array.from({ length: width }, (_, i) => populated[0]?.[i]?.trim() || `Column ${i + 1}`);
  const data = populated.slice(1).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
  if (headers.length > 100 || data.length > 10_000) throw new Error("For this workspace, files are limited to 100 columns and 10,000 rows.");
  return { headers, rows: data };
}

export function summarizeDataset(dataset: Dataset) {
  return dataset.headers.map((name, column) => {
    const values = dataset.rows.map((row) => row[column] ?? "");
    const nums = values.map((value) => value.trim() === "" ? Number.NaN : Number(value)).filter(Number.isFinite);
    const numeric = nums.length > 0 && nums.length >= values.filter((v) => v.trim() !== "").length * 0.7;
    const sorted = [...nums].sort((a, b) => a - b);
    const median = sorted.length ? (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.ceil((sorted.length - 1) / 2)]!) / 2 : null;
    return { name, column, missing: values.filter((v) => v.trim() === "").length, numeric, count: nums.length,
      sum: numeric ? nums.reduce((total, value) => total + value, 0) : null,
      mean: numeric ? nums.reduce((total, value) => total + value, 0) / nums.length : null,
      median: numeric ? median : null, min: numeric ? Math.min(...nums) : null, max: numeric ? Math.max(...nums) : null };
  });
}

export function trimDataset(dataset: Dataset): Dataset {
  return { headers: dataset.headers.map((v) => v.trim()), rows: dataset.rows.map((row) => row.map((v) => v.trim())) };
}

export function removeEmptyRows(dataset: Dataset): Dataset {
  return { ...dataset, rows: dataset.rows.filter((row) => row.some((v) => v.trim() !== "")) };
}

export function removeDuplicateRows(dataset: Dataset): Dataset {
  const seen = new Set<string>();
  return { ...dataset, rows: dataset.rows.filter((row) => {
    const key = JSON.stringify(row);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }) };
}

export function toCsv(dataset: Dataset): string {
  return [dataset.headers, ...dataset.rows].map((row) => row.map((value) => /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value).join(",")).join("\r\n");
}
