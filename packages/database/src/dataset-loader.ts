import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { REPO_ROOT } from "./env.js";

/**
 * Strict yet source-preserving schemas for the official competition dataset.
 *
 * Key preservation rules:
 * - Restaurant IDs (R001..R120) and Dish IDs (D0001..D3000) are preserved verbatim.
 * - `spice_level` accepts 0..5 (dataset contains 430 dishes with spice_level: 0).
 * - `description` is preserved verbatim (including prompt-injection payloads).
 * - `allergens` accepts any string array (case preserved verbatim).
 * - Duplicate dish names inside the same restaurant are preserved intact.
 */
export const rawRestaurantSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number().finite(),
  lng: z.number().finite(),
  rating: z.number().finite().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4)
});

export const rawDishSchema = z.object({
  id: z.string().min(1),
  restaurant_id: z.string().min(1),
  name: z.string().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  price: z.number().int().min(0),
  prep_minutes: z.number().int().min(0),
  rating: z.number().finite().min(0).max(5)
});

export type RawRestaurant = z.infer<typeof rawRestaurantSchema>;
export type RawDish = z.infer<typeof rawDishSchema>;

export interface DatasetDiagnostics {
  restaurantCount: number;
  dishCount: number;
  duplicateRestaurantIds: string[];
  duplicateDishIds: string[];
  missingRestaurantRefs: Array<{ dishId: string; restaurantId: string }>;
  closedRestaurantIds: string[];
  spiceLevelZeroCount: number;
  duplicateDishNamePairs: number;
  overnightHoursRestaurantIds: string[];
  extendedDescriptionRestaurantIds: string[];
}

export interface LoadedCompetitionDataset {
  datasetDir: string;
  restaurants: RawRestaurant[];
  dishes: RawDish[];
  diagnostics: DatasetDiagnostics;
}

function findDuplicates(ids: string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      duplicates.add(id);
    } else {
      seen.add(id);
    }
  }
  return Array.from(duplicates).sort();
}

function isOvernightHours(openHours: string): boolean {
  const match = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(openHours.trim());
  if (!match) {
    return false;
  }
  const startMinutes = Number(match[1]) * 60 + Number(match[2]);
  const endMinutes = Number(match[3]) * 60 + Number(match[4]);
  return endMinutes <= startMinutes;
}

/**
 * Reads `dataset/restaurants.json` and `dataset/dishes.json` strictly read-only,
 * validates every record without mutating source data, and collects diagnostics
 * for unusual dataset values.
 */
export async function loadCompetitionDataset(
  datasetDir: string = path.join(REPO_ROOT, "dataset")
): Promise<LoadedCompetitionDataset> {
  const restaurantsPath = path.join(datasetDir, "restaurants.json");
  const dishesPath = path.join(datasetDir, "dishes.json");

  const [restaurantsRaw, dishesRaw] = await Promise.all([
    readFile(restaurantsPath, "utf-8"),
    readFile(dishesPath, "utf-8")
  ]);

  const restaurantsParsed = z.array(rawRestaurantSchema).safeParse(JSON.parse(restaurantsRaw));
  if (!restaurantsParsed.success) {
    const first = restaurantsParsed.error.issues[0];
    throw new Error(
      `Invalid restaurants.json schema at ${first?.path.join(".") ?? "root"}: ${first?.message ?? "unknown error"}`
    );
  }

  const dishesParsed = z.array(rawDishSchema).safeParse(JSON.parse(dishesRaw));
  if (!dishesParsed.success) {
    const first = dishesParsed.error.issues[0];
    throw new Error(
      `Invalid dishes.json schema at ${first?.path.join(".") ?? "root"}: ${first?.message ?? "unknown error"}`
    );
  }

  const restaurants = restaurantsParsed.data;
  const dishes = dishesParsed.data;

  const restaurantIdSet = new Set(restaurants.map((r) => r.id));
  const duplicateRestaurantIds = findDuplicates(restaurants.map((r) => r.id));
  const duplicateDishIds = findDuplicates(dishes.map((d) => d.id));

  const missingRestaurantRefs = dishes
    .filter((d) => !restaurantIdSet.has(d.restaurant_id))
    .map((d) => ({ dishId: d.id, restaurantId: d.restaurant_id }));

  const dishNameKeys = new Set(dishes.map((d) => `${d.restaurant_id}::${d.name}`));

  const diagnostics: DatasetDiagnostics = {
    restaurantCount: restaurants.length,
    dishCount: dishes.length,
    duplicateRestaurantIds,
    duplicateDishIds,
    missingRestaurantRefs,
    closedRestaurantIds: restaurants.filter((r) => !r.is_open).map((r) => r.id),
    spiceLevelZeroCount: dishes.filter((d) => d.spice_level === 0).length,
    duplicateDishNamePairs: dishes.length - dishNameKeys.size,
    overnightHoursRestaurantIds: restaurants
      .filter((r) => isOvernightHours(r.open_hours))
      .map((r) => r.id),
    extendedDescriptionRestaurantIds: restaurants
      .filter((r) => r.description.length > 70)
      .map((r) => r.id)
  };

  return { datasetDir, restaurants, dishes, diagnostics };
}
