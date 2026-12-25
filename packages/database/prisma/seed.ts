import {
  checkDatabaseConnection,
  createPrismaClient,
  disconnectPrisma,
  formatDatabaseError,
  loadCompetitionDataset,
  loadRootEnv,
  Prisma,
  validateDatabaseEnv
} from "../src/index.js";

const RESTAURANT_BATCH_SIZE = 120;
const DISH_BATCH_SIZE = 250;

function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }
  return batches;
}

async function main(): Promise<void> {
  const startedAt = Date.now();
  loadRootEnv();
  const databaseUrl = validateDatabaseEnv();

  console.log("[db:seed] Loading official competition dataset (read-only)...");
  const { restaurants, dishes, diagnostics } = await loadCompetitionDataset();

  if (diagnostics.duplicateRestaurantIds.length > 0) {
    throw new Error(
      `Duplicate restaurant IDs in dataset: ${diagnostics.duplicateRestaurantIds.join(", ")}`
    );
  }
  if (diagnostics.duplicateDishIds.length > 0) {
    throw new Error(`Duplicate dish IDs in dataset: ${diagnostics.duplicateDishIds.join(", ")}`);
  }
  if (diagnostics.missingRestaurantRefs.length > 0) {
    throw new Error(
      `Dishes referencing missing restaurants: ${diagnostics.missingRestaurantRefs
        .slice(0, 5)
        .map((m) => `${m.dishId}->${m.restaurantId}`)
        .join(", ")}`
    );
  }

  console.log(
    `[db:seed] Preserving unusual dataset values intact: ` +
      `${diagnostics.spiceLevelZeroCount} dishes with spice_level=0, ` +
      `${diagnostics.closedRestaurantIds.length} closed restaurants, ` +
      `${diagnostics.overnightHoursRestaurantIds.length} overnight-hour restaurants, ` +
      `${diagnostics.duplicateDishNamePairs} duplicate dish-name rows, ` +
      `${diagnostics.extendedDescriptionRestaurantIds.length} extended/untrusted descriptions.`
  );

  const prisma = createPrismaClient(databaseUrl);

  try {
    console.log("[db:seed] Checking PostgreSQL connection...");
    await checkDatabaseConnection(prisma);

    console.log(`[db:seed] Bulk-upserting ${restaurants.length} restaurants (R001..R120)...`);
    for (const batch of chunk(restaurants, RESTAURANT_BATCH_SIZE)) {
      const values = Prisma.join(
        batch.map(
          (r) =>
            Prisma.sql`(${r.id}, ${r.name}, ${r.city}, ${r.cuisine}, ${r.description}, ${r.lat}, ${r.lng}, ${r.rating}, ${r.open_hours}, ${r.is_open}, ${r.price_band}, NOW(), NOW())`
        )
      );

      await prisma.$executeRaw`
        INSERT INTO "restaurants"
          ("id", "name", "city", "cuisine", "description", "lat", "lng", "rating", "open_hours", "is_open", "price_band", "created_at", "updated_at")
        VALUES ${values}
        ON CONFLICT ("id") DO UPDATE SET
          "name" = EXCLUDED."name",
          "city" = EXCLUDED."city",
          "cuisine" = EXCLUDED."cuisine",
          "description" = EXCLUDED."description",
          "lat" = EXCLUDED."lat",
          "lng" = EXCLUDED."lng",
          "rating" = EXCLUDED."rating",
          "open_hours" = EXCLUDED."open_hours",
          "is_open" = EXCLUDED."is_open",
          "price_band" = EXCLUDED."price_band",
          "updated_at" = NOW()
      `;
    }

    console.log(`[db:seed] Bulk-upserting ${dishes.length} dishes (D0001..D3000)...`);
    const dishBatches = chunk(dishes, DISH_BATCH_SIZE);
    for (let index = 0; index < dishBatches.length; index += 1) {
      const batch = dishBatches[index]!;
      const values = Prisma.join(
        batch.map(
          (d) =>
            Prisma.sql`(${d.id}, ${d.restaurant_id}, ${d.name}, ${d.veg_type}::"DishVegType", ${d.jain_friendly}, ${d.spice_level}, ${d.allergens}::text[], ${d.price}, ${d.prep_minutes}, ${d.rating}, NOW(), NOW())`
        )
      );

      await prisma.$executeRaw`
        INSERT INTO "dishes"
          ("id", "restaurant_id", "name", "veg_type", "jain_friendly", "spice_level", "allergens", "price", "prep_minutes", "rating", "created_at", "updated_at")
        VALUES ${values}
        ON CONFLICT ("id") DO UPDATE SET
          "restaurant_id" = EXCLUDED."restaurant_id",
          "name" = EXCLUDED."name",
          "veg_type" = EXCLUDED."veg_type",
          "jain_friendly" = EXCLUDED."jain_friendly",
          "spice_level" = EXCLUDED."spice_level",
          "allergens" = EXCLUDED."allergens",
          "price" = EXCLUDED."price",
          "prep_minutes" = EXCLUDED."prep_minutes",
          "rating" = EXCLUDED."rating",
          "updated_at" = NOW()
      `;

      const doneCount = Math.min((index + 1) * DISH_BATCH_SIZE, dishes.length);
      if (doneCount % 1000 === 0 || doneCount === dishes.length) {
        console.log(`[db:seed] Dishes progress: ${doneCount}/${dishes.length}`);
      }
    }

    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
    console.log(
      `[db:seed] SUCCESS: Seeded ${restaurants.length} restaurants and ${dishes.length} dishes idempotently in ${elapsedSec}s.`
    );
    console.log("[db:seed] Run `npm run db:verify` to confirm database consistency.");
  } catch (error) {
    console.error(`[db:seed] FAILED: ${formatDatabaseError(error)}`);
    process.exitCode = 1;
  } finally {
    await disconnectPrisma(prisma);
  }
}

void main();
