const fs = require("node:fs/promises");
const path = require("node:path");

// Refresh availability from the calendar-month files used by the charts.
// Keep the existing frontend catalog and station labels.
async function run() {
  const stationsFile = path.resolve(__dirname, "../client/app/assets/data/stations.json");
  const monthlyDirectory = path.resolve(__dirname, "../client/public/data/monthly");
  const payload = JSON.parse(await fs.readFile(stationsFile, "utf8"));
  const data = new Map();
  let latestYear = 0;
  for (const station of payload.stations) {
    const { d } = JSON.parse(await fs.readFile(path.join(monthlyDirectory, `${station.id}.json`), "utf8"));
    data.set(station.id, d);
    for (const row of d) latestYear = Math.max(latestYear, row[0]);
  }
  const freshYear = process.argv[2] ? Number(process.argv[2]) : latestYear;
  if (!Number.isInteger(freshYear) || freshYear < 1951 || freshYear > latestYear) {
    throw new Error("Invalid availability year");
  }
  const hasValue = (row, start) => row.slice(start, start + 3).some((value) => value != null);
  for (const station of payload.stations) {
    const monthly = data.get(station.id);
    const fresh = monthly.filter((row) => row[0] === freshYear);
    station.hasTemperatureData = monthly.some((row) => hasValue(row, 8));
    station.hasFreshTemperatureData = fresh.some((row) => hasValue(row, 8));
    station.hasFreshLevelData = fresh.some((row) => hasValue(row, 2));
  }
  payload.freshYear = freshYear;
  await fs.writeFile(stationsFile, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`Updated availability for ${payload.stations.length} catalog stations; freshYear=${freshYear}`);
}

run().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
