const test = require("node:test");
const assert = require("node:assert/strict");
const { parseImgwMonthly } = require("./imgw-monthly-csv");
const { aggregate, daysInMonth } = require("./static-data-aggregation");

const line = '150190100,"NIWKA","Biała Przemsza (2128)",2025,01,2,186,2.390,,11';

test("preserves source year, both month numbers, fractional flow and missing temperature", () => {
  assert.deepEqual(parseImgwMonthly(`${line}\r\n`, 2025), [{
    station_id: 150190100, year: 2025, h_month: 1, type: 2,
    level: 186, flow: 2.39, temperature: null, month: 11,
  }]);
});

test("handles quoted station labels, NULL fields and IMGW sentinels", () => {
  const csv = '150190100,"A, B ""C""",Rzeka,2025,01,2,9999,99999.999,99.9,11\n' +
    '150190100,NIWKA,Rzeka,2025,02,2,NULL,,NULL,12';
  for (const row of parseImgwMonthly(csv, 2025)) {
    assert.equal(row.level, null);
    assert.equal(row.flow, null);
    assert.equal(row.temperature, null);
  }
});

test("rejects wrong years, inconsistent months, duplicate measurements and invalid values", () => {
  assert.throws(() => parseImgwMonthly(line, 2024), /year/);
  assert.throws(() => parseImgwMonthly(line.replace(/,11$/, ',10'), 2025), /month/);
  assert.throws(() => parseImgwMonthly(`${line}\n${line}`, 2025), /duplicate/);
  assert.throws(() => parseImgwMonthly(line.replace('2.390', 'oops'), 2025), /measurement/);
});

test("keeps missing August measurements for Śrem despite an incorrect source hydrological month", () => {
  const corrections = [];
  const [row] = parseImgwMonthly('152170010,ŚREM,Warta,2025,09,2,,,,08', 2025, (entry) => corrections.push(entry));
  assert.equal(row.month, 8);
  assert.equal(row.h_month, 10);
  assert.equal(row.flow, null);
  assert.equal(corrections.length, 1);
});

test("Niwka 2025 source data gives 3.09 for the hydrological year, spanning two calendar years", () => {
  const flows = [2.39, 3.05, 3.46, 3.04, 3.58, 3.39, 3.63, 2.81, 3.21, 2.83, 2.7, 2.95];
  const csv = flows.map((flow, index) =>
    `150190100,NIWKA,Rzeka,2025,${index + 1},2,186,${flow},,${((index + 10) % 12) + 1}`
  ).join('\n');
  const rows = parseImgwMonthly(csv, 2025);
  const byCalendarYear = new Map();
  const weighted = rows.map((row) => {
    const year = row.year - (row.month >= 11 ? 1 : 0);
    byCalendarYear.set(year, (byCalendarYear.get(year) || 0) + 1);
    return { value: row.flow, weight: daysInMonth(year, row.month) };
  });
  assert.equal(Number(aggregate(weighted, 'avg').toFixed(2)), 3.09);
  assert.deepEqual([...byCalendarYear], [[2024, 2], [2025, 10]]);
});
