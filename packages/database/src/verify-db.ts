import {
  checkDatabaseConnection,
  createPrismaClient,
  disconnectPrisma,
  formatDatabaseError,
  loadCompetitionDataset,
  loadRootEnv,
  validateDatabaseEnv
} from "./index.js";

function diffIds(expected: string[], actual: string[]) {
  const expectedSet = new Set(expected);
  const actualSet = new Set(actual);
  return {
    missingInDb: expected.filter((id) => !actualSet.has(id)).sort(),
    extraInDb: actual.filter((id) => !expectedSet.has(id)).sort()
  };
}

async function main(): Promise<void> {
  loadRootEnv();
  const databaseUrl = validateDatabaseEnv();
  const dataset = await loadCompetitionDataset();

  const prisma = createPrismaClient(databaseUrl);

  try {
    await checkDatabaseConnection(prisma);

    const [dbRestaurants, dbDishes, spiceZeroDbCount, closedDbCount] = await Promise.all([
      prisma.restaurant.findMany({ select: { id: true } }),
      prisma.dish.findMany({ select: { id: true, restaurantId: true } }),
      prisma.dish.count({ where: { spiceLevel: 0 } }),
      prisma.restaurant.count({ where: { isOpen: false } })
    ]);

    const dbRestaurantIds = dbRestaurants.map((r) => r.id);
    const dbDishIds = dbDishes.map((d) => d.id);
    const dbRestaurantIdSet = new Set(dbRestaurantIds);

    const missingRestaurantRefsInDb = dbDishes.filter((d) => !dbRestaurantIdSet.has(d.restaurantId));

    const duplicateRestaurantIdsInDb = dbRestaurantIds.length - new Set(dbRestaurantIds).size;
    const duplicateDishIdsInDb = dbDishIds.length - new Set(dbDishIds).size;

    const dishCountByRestaurant = new Map<string, number>();
    for (const restaurantId of dbRestaurantIds) {
      dishCountByRestaurant.set(restaurantId, 0);
    }
    for (const dish of dbDishes) {
      dishCountByRestaurant.set(
        dish.restaurantId,
        (dishCountByRestaurant.get(dish.restaurantId) ?? 0) + 1
      );
    }
    const restaurantsNotHaving25Dishes = Array.from(dishCountByRestaurant.entries())
      .filter(([, count]) => count !== 25)
      .map(([id, count]) => ({ id, count }));
    const dishCounts = Array.from(dishCountByRestaurant.values());
    const minDishesPerRestaurant = dishCounts.length > 0 ? Math.min(...dishCounts) : 0;
    const maxDishesPerRestaurant = dishCounts.length > 0 ? Math.max(...dishCounts) : 0;

    const restaurantDiff = diffIds(
      dataset.restaurants.map((r) => r.id),
      dbRestaurantIds
    );
    const dishDiff = diffIds(
      dataset.dishes.map((d) => d.id),
      dbDishIds
    );

    console.log("=== Twiggy Genie — Database Verification Report ===");
    console.log(
      `Restaurants: ${dbRestaurants.length} in DB / ${dataset.restaurants.length} in dataset`
    );
    console.log(`Dishes:      ${dbDishes.length} in DB / ${dataset.dishes.length} in dataset`);
    console.log(`Missing restaurant references (dishes -> restaurants): ${missingRestaurantRefsInDb.length}`);
    console.log(
      `Duplicate IDs — dataset restaurants: ${dataset.diagnostics.duplicateRestaurantIds.length}, ` +
        `dataset dishes: ${dataset.diagnostics.duplicateDishIds.length}, ` +
        `DB restaurants: ${duplicateRestaurantIdsInDb}, DB dishes: ${duplicateDishIdsInDb}`
    );
    console.log(
      `Restaurant ID consistency — missing in DB: ${restaurantDiff.missingInDb.length}, extra in DB: ${restaurantDiff.extraInDb.length}`
    );
    console.log(
      `Dish ID consistency       — missing in DB: ${dishDiff.missingInDb.length}, extra in DB: ${dishDiff.extraInDb.length}`
    );
    console.log(
      `Dishes per restaurant     — min: ${minDishesPerRestaurant}, max: ${maxDishesPerRestaurant}, not equal to 25: ${restaurantsNotHaving25Dishes.length}`
    );
    console.log(
      `Preserved spice_level=0 dishes: ${spiceZeroDbCount} in DB / ${dataset.diagnostics.spiceLevelZeroCount} in dataset`
    );
    console.log(
      `Preserved closed restaurants:   ${closedDbCount} in DB / ${dataset.diagnostics.closedRestaurantIds.length} in dataset`
    );

    const ok =
      dbRestaurants.length === dataset.restaurants.length &&
      dbDishes.length === dataset.dishes.length &&
      missingRestaurantRefsInDb.length === 0 &&
      dataset.diagnostics.duplicateRestaurantIds.length === 0 &&
      dataset.diagnostics.duplicateDishIds.length === 0 &&
      duplicateRestaurantIdsInDb === 0 &&
      duplicateDishIdsInDb === 0 &&
      restaurantDiff.missingInDb.length === 0 &&
      restaurantDiff.extraInDb.length === 0 &&
      dishDiff.missingInDb.length === 0 &&
      dishDiff.extraInDb.length === 0 &&
      restaurantsNotHaving25Dishes.length === 0 &&
      spiceZeroDbCount === dataset.diagnostics.spiceLevelZeroCount &&
      closedDbCount === dataset.diagnostics.closedRestaurantIds.length;

    if (!ok) {
      if (restaurantsNotHaving25Dishes.length > 0) {
        console.error(
          `Sample restaurants with != 25 dishes: ${restaurantsNotHaving25Dishes
            .slice(0, 10)
            .map((r) => `${r.id}(${r.count})`)
            .join(", ")}`
        );
      }
      if (restaurantDiff.missingInDb.length > 0) {
        console.error(
          `Sample missing restaurant IDs: ${restaurantDiff.missingInDb.slice(0, 10).join(", ")}`
        );
      }
      if (dishDiff.missingInDb.length > 0) {
        console.error(`Sample missing dish IDs: ${dishDiff.missingInDb.slice(0, 10).join(", ")}`);
      }
      console.error("[db:verify] FAILED: Database does not match the official dataset.");
      process.exitCode = 1;
      return;
    }

    console.log("[db:verify] SUCCESS: Database matches the official dataset 100%.");
  } catch (error) {
    console.error(`[db:verify] FAILED: ${formatDatabaseError(error)}`);
    process.exitCode = 1;
  } finally {
    await disconnectPrisma(prisma);
  }
}

void main();
