const ExcelJS = require("exceljs");

function riskScore(risks = []) {
  const weights = { high: 22, medium: 12, low: 5 };
  return Math.min(
    100,
    risks.reduce((sum, risk) => sum + (weights[String(risk.level || "").toLowerCase()] || 5), 0),
  );
}

function styleTitle(sheet, title, subtitle) {
  sheet.mergeCells("A1:H1");
  sheet.getCell("A1").value = title;
  sheet.getCell("A1").font = { bold: true, size: 18, color: { argb: "FFFFFFFF" } };
  sheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF17201D" } };
  sheet.getRow(1).height = 30;
  if (subtitle) {
    sheet.mergeCells("A2:H2");
    sheet.getCell("A2").value = subtitle;
    sheet.getCell("A2").font = { italic: true, color: { argb: "FF66736E" } };
  }
}

function styleHeader(row) {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FF17201D" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDCEEE5" } };
    cell.alignment = { horizontal: "center" };
    cell.border = { bottom: { style: "thin", color: { argb: "FFB9D8C8" } } };
  });
}

function autofit(sheet) {
  sheet.columns.forEach((column) => {
    let max = 12;
    column.eachCell({ includeEmpty: false }, (cell) => {
      const value = cell.value && typeof cell.value === "object" && cell.value.formula ? cell.value.formula : cell.value;
      max = Math.max(max, String(value || "").length + 2);
    });
    column.width = Math.min(max, 42);
  });
}

function addRowsSheet(sheet, title, subtitle, headers, rows) {
  styleTitle(sheet, title, subtitle);
  sheet.addRow([]);
  const headerRow = sheet.addRow(headers);
  styleHeader(headerRow);
  rows.forEach((row) => sheet.addRow(row));
  sheet.views = [{ state: "frozen", ySplit: 4 }];
  autofit(sheet);
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Use POST to export a workbook." });
    return;
  }

  try {
    const payload = req.body || {};
    const project = payload.project || {};
    const estimate = payload.estimate || [];
    const quantities = payload.quantities || [];
    const risks = payload.risks || [];
    const files = payload.files || [];
    const score = riskScore(risks);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "PipeBid AI";
    workbook.created = new Date();

    const summary = workbook.addWorksheet("Executive Summary", { views: [{ showGridLines: false }] });
    const estimateSheet = workbook.addWorksheet("Estimate", { views: [{ showGridLines: false }] });
    const quantitySheet = workbook.addWorksheet("Quantities", { views: [{ showGridLines: false }] });
    const riskSheet = workbook.addWorksheet("Risks", { views: [{ showGridLines: false }] });
    const filesSheet = workbook.addWorksheet("Files", { views: [{ showGridLines: false }] });

    styleTitle(summary, "PipeBid AI Executive Summary", "AI-generated draft estimate for estimator review");
    const dataStart = 5;
    const totalRow = dataStart + estimate.length;
    [
      ["Project", project.name || "Untitled Utility Estimate"],
      ["Region", project.region || ""],
      ["Bid due date", project.dueDate || ""],
      ["Generated", new Date().toISOString().slice(0, 16).replace("T", " ")],
      ["Risk score", score],
      ["Recommendation", score >= 65 ? "Pursue with qualifications" : "Pursue"],
      ["Direct cost", { formula: `'Estimate'!E${totalRow}` }],
      ["Risk contingency", { formula: `'Estimate'!E${totalRow + 1}` }],
      ["OH & profit", { formula: `'Estimate'!E${totalRow + 2}` }],
      ["Recommended bid", { formula: `'Estimate'!E${totalRow + 3}` }],
    ].forEach((row) => summary.addRow(row));
    summary.getColumn(1).font = { bold: true };
    ["B10", "B11", "B12", "B13"].forEach((address) => {
      summary.getCell(address).numFmt = "$#,##0";
    });
    autofit(summary);

    styleTitle(estimateSheet, "Estimate Workbook", "Editable quantities and rates with live formulas");
    estimateSheet.addRow([]);
    styleHeader(estimateSheet.addRow(["Cost item", "Quantity", "Unit", "Rate", "Total"]));
    estimate.forEach((item, index) => {
      const rowNumber = dataStart + index;
      estimateSheet.addRow([item.item, item.quantity, item.unit, item.rate, { formula: `B${rowNumber}*D${rowNumber}` }]);
    });
    estimateSheet.addRow([null, null, null, "Direct cost", { formula: `SUM(E${dataStart}:E${totalRow - 1})` }]);
    estimateSheet.addRow([null, null, null, "Risk contingency", { formula: `E${totalRow}*${score >= 65 ? 0.075 : 0.05}` }]);
    estimateSheet.addRow([null, null, null, "OH & profit", { formula: `(E${totalRow}+E${totalRow + 1})*0.18` }]);
    estimateSheet.addRow([null, null, null, "Recommended bid", { formula: `SUM(E${totalRow}:E${totalRow + 2})` }]);
    estimateSheet.getColumn(4).numFmt = "$#,##0";
    estimateSheet.getColumn(5).numFmt = "$#,##0";
    estimateSheet.views = [{ state: "frozen", ySplit: 4, showGridLines: false }];
    autofit(estimateSheet);

    addRowsSheet(
      quantitySheet,
      "Quantity Takeoff",
      "Imported and AI-detected quantities",
      ["Item", "Quantity", "Unit", "Confidence"],
      quantities.map((item) => [item.item, item.quantity, item.unit, item.confidence]),
    );
    quantitySheet.getColumn(4).numFmt = '0"%"';

    addRowsSheet(
      riskSheet,
      "Risk Register",
      "Estimator review items",
      ["Level", "Risk", "Notes", "Owner"],
      risks.map((risk) => [risk.level, risk.title, risk.text, risk.owner]),
    );
    riskSheet.getColumn(3).alignment = { wrapText: true, vertical: "top" };

    addRowsSheet(
      filesSheet,
      "Tender Files",
      "Files included in the estimate session",
      ["Type", "File name", "Size"],
      files.map((file) => [file.type, file.name, file.size]),
    );

    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="pipebid-estimate-workbook.xlsx"');
    res.status(200).send(Buffer.from(buffer));
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};
