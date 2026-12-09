const parseCsv = (text) => {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (char === "," || char === "\n")) {
      row.push(field.replace(/\r$/, ""));
      field = "";
      if (char === "\n") { rows.push(row); row = []; }
    } else field += char;
  }
  if (quoted) throw new Error("Unclosed CSV quote");
  if (field || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  return rows.filter((row) => row.some((field) => field.trim()));
};

const parseImgwMonthly = (text, expectedYear, onCorrection = () => {}) => {
  const keys = new Set();
  return parseCsv(text).map((fields, index) => {
    const fail = (message) => { throw new Error(`CSV row ${index + 1}: ${message}`); };
    if (fields.length !== 10) fail("expected 10 fields");
    const integer = (field) => {
      if (!/^\d+$/.test(field.trim())) fail(`invalid integer: ${field}`);
      return Number(field);
    };
    const value = (field, sentinel) => {
      if (!field.trim() || field.trim().toUpperCase() === "NULL") return null;
      const number = Number(field);
      if (!Number.isFinite(number)) fail(`invalid measurement: ${field}`);
      return number === sentinel ? null : number;
    };
    const record = {
      station_id: integer(fields[0]),
      year: integer(fields[3]),
      h_month: integer(fields[4]),
      type: integer(fields[5]),
      level: value(fields[6], 9999),
      flow: value(fields[7], 99999.999),
      temperature: value(fields[8], 99.9),
      month: integer(fields[9]),
    };
    if (record.year !== expectedYear) fail("unexpected hydrological year");
    if (![1, 2, 3].includes(record.type)) fail("invalid statistic type");
    if (record.h_month < 1 || record.h_month > 12 || record.month < 1 || record.month > 12) {
      fail("invalid month");
    }
    if (record.month !== ((record.h_month + 9) % 12) + 1) {
      // IMGW 2025: Śrem has three empty August rows labelled h_month=9 (July).
      // Retain the explicit calendar month and the missing measurements.
      if (record.level == null && record.flow == null && record.temperature == null) {
        onCorrection({ row: index + 1, stationId: record.station_id, from: record.h_month, month: record.month });
        record.h_month = ((record.month + 1) % 12) + 1;
      } else {
        fail("inconsistent hydrological/calendar month");
      }
    }
    if (record.temperature > 50) record.temperature = null;
    const key = `${record.station_id}/${record.year}/${record.h_month}/${record.type}`;
    if (keys.has(key)) fail(`duplicate measurement: ${key}`);
    keys.add(key);
    return record;
  });
};

module.exports = { parseImgwMonthly };
