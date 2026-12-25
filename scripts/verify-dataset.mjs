import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const datasetDir = path.resolve(__dirname, "..", "dataset");

const REQUIRED_FILES = [
  "restaurants.json",
  "restaurants.csv",
  "dishes.json",
  "dishes.csv",
  "intents.json",
  "README.md"
];

async function main() {
  console.log("Twiggy Genie — Read-Only Dataset Verification");
  console.log("Dataset directory:", datasetDir);

  const fileContents = new Map();
  for (const filename of REQUIRED_FILES) {
    const filePath = path.join(datasetDir, filename);
    const content = await readFile(filePath, "utf-8");
    fileContents.set(filename, content);
  }

  const restaurants = JSON.parse(fileContents.get("restaurants.json"));
  const dishes = JSON.parse(fileContents.get("dishes.json"));
  const intents = JSON.parse(fileContents.get("intents.json"));

  const cities = Array.from(new Set(restaurants.map((r) => r.city))).sort();
  const closedRestaurants = restaurants.filter((r) => !r.is_open).map((r) => r.id);
  const spiceLevels = Array.from(new Set(dishes.map((d) => d.spice_level))).sort((a, b) => a - b);
  const openHours = Array.from(new Set(restaurants.map((r) => r.open_hours))).sort();
  const longDescriptions = restaurants
    .filter((r) => r.description.length > 70)
    .map((r) => r.id);

  console.log(`- Required files present: ${REQUIRED_FILES.length}/${REQUIRED_FILES.length}`);
  console.log(`- Restaurants: ${restaurants.length} (expected 120)`);
  console.log(`- Dishes: ${dishes.length} (expected 3000)`);
  console.log(`- Intents: ${intents.length} (expected 40)`);
  console.log(`- Cities (${cities.length}): ${cities.join(", ")}`);
  console.log(`- Closed restaurants (${closedRestaurants.length}): ${closedRestaurants.join(", ")}`);
  console.log(`- Distinct spice_level values: ${spiceLevels.join(", ")}`);
  console.log(`- Distinct open_hours values: ${openHours.join(", ")}`);
  console.log(
    `- Restaurants with extended descriptions / prompt-injection checks (${longDescriptions.length}): ${longDescriptions.join(", ")}`
  );

  const ok =
    restaurants.length === 120 &&
    dishes.length === 3000 &&
    intents.length === 40 &&
    cities.length === 6;

  if (!ok) {
    console.error("ERROR: Dataset counts did not match competition expectations.");
    process.exit(1);
  }

  console.log("SUCCESS: Dataset verified (read-only; no files modified).");
}

main().catch((error) => {
  console.error("Dataset verification failed:", error);
  process.exit(1);
});
