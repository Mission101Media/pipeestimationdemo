const XLSX = require("xlsx");

const headerAliases = {
  item: new Set(["item", "description", "work item", "boq item", "activity", "scope"]),
  quantity: new Set(["qty", "quantity", "estimated quantity", "boq quantity", "amount"]),
  unit: new Set(["unit", "uom", "measure", "unit of measure"]),
  rate: new Set(["rate", "unit rate", "unit price", "price", "cost", "unit cost"]),
};

function normalizeHeader(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function toNumber(value, fallback = 0) {
  if (typeof value === "number") return value;
  const cleaned = String(value ?? "").replace(/[^0-9.-]/g, "");
  if (!cleaned || cleaned === "." || cleaned === "-" || cleaned === "-.") return fallback;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function guessRate(item, unit) {
  const text = `${item} ${unit}`.toLowerCase();
  if (text.includes("water") || text.includes("pipe")) return text.includes("ea") ? 2400 : 1180;
  if (text.includes("sewer") || text.includes("storm")) return 960;
  if (text.includes("manhole") || text.includes("catch basin")) return 22500;
  if (text.includes("valve") || text.includes("hydrant")) return 6800;
  if (text.includes("excavat")) return 74;
  if (text.includes("asphalt") || text.includes("pavement")) return 118;
  if (text.includes("service")) return 5200;
  if (text.includes("traffic")) return 185000;
  return 500;
}

function parseCsv(text) {
  const workbook = XLSX.read(text, { type: "string", raw: false });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
}

function parseXlsx(base64) {
  const workbook = XLSX.read(Buffer.from(base64, "base64"), { type: "buffer", cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
}

function detectColumns(rows) {
  for (let rowIndex = 0; rowIndex < Math.min(rows.length, 20); rowIndex += 1) {
    const normalized = rows[rowIndex].map(normalizeHeader);
    let score = 0;
    normalized.forEach((header) => {
      Object.values(headerAliases).forEach((aliases) => {
        if (aliases.has(header)) score += 1;
      });
    });

    if (score >= 2) {
      const mapping = {};
      normalized.forEach((header, columnIndex) => {
        Object.entries(headerAliases).forEach(([field, aliases]) => {
          if (aliases.has(header) && mapping[field] === undefined) mapping[field] = columnIndex;
        });
      });
      return { headerIndex: rowIndex, mapping };
    }
  }

  return { headerIndex: 0, mapping: { item: 0, quantity: 1, unit: 2, rate: 3 } };
}

function rowsToEstimate(rows) {
  const { headerIndex, mapping } = detectColumns(rows);
  const estimate = [];

  rows.slice(headerIndex + 1).forEach((row) => {
    if (!row || !row.some((cell) => String(cell || "").trim())) return;
    const item = String(row[mapping.item ?? 0] || "").trim();
    if (!item || headerAliases.item.has(normalizeHeader(item))) return;

    const quantity = toNumber(row[mapping.quantity ?? 1], 1);
    const unit = String(row[mapping.unit ?? 2] || "ea").trim() || "ea";
    const rawRate = mapping.rate !== undefined ? row[mapping.rate] : undefined;
    const rate = rawRate === undefined || rawRate === "" ? guessRate(item, unit) : toNumber(rawRate, guessRate(item, unit));

    estimate.push({ item, quantity, unit, rate });
  });

  return estimate;
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Use POST to import a BOQ." });
    return;
  }

  try {
    const { filename, content, encoding = "base64" } = req.body || {};
    if (!filename || !content) throw new Error("Upload a CSV or XLSX bill of quantities.");

    const ext = filename.split(".").pop().toLowerCase();
    let rows;
    if (["xlsx", "xlsm", "xls"].includes(ext)) {
      rows = parseXlsx(content);
    } else if (["csv", "tsv", "txt"].includes(ext)) {
      const text = encoding === "text" ? content : Buffer.from(content, "base64").toString("utf8");
      rows = parseCsv(text);
    } else {
      throw new Error("Please upload a CSV or XLSX bill of quantities.");
    }

    const estimate = rowsToEstimate(rows);
    if (!estimate.length) {
      throw new Error("No estimate rows were found. Include item, quantity, unit, and rate columns.");
    }

    res.status(200).json({ estimate, source: filename });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};
