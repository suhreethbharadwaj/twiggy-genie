import { describe, expect, it } from "vitest";
import {
  formatDatabaseError,
  loadCompetitionDataset,
  Prisma,
  validateDatabaseEnv
} from "@twiggy/database";

describe("@twiggy/database dataset loader and helpers", () => {
  it("loads and validates all 120 restaurants and 3,000 dishes without modifying IDs or unusual values", async () => {
    const { restaurants, dishes, diagnostics } = await loadCompetitionDataset();

    expect(restaurants).toHaveLength(120);
    expect(dishes).toHaveLength(3000);
    expect(restaurants[0]?.id).toBe("R001");
    expect(restaurants[119]?.id).toBe("R120");
    expect(dishes[0]?.id).toBe("D0001");
    expect(dishes[2999]?.id).toBe("D3000");

    expect(diagnostics.duplicateRestaurantIds).toHaveLength(0);
    expect(diagnostics.duplicateDishIds).toHaveLength(0);
    expect(diagnostics.missingRestaurantRefs).toHaveLength(0);

    // Unusual competition values preserved verbatim
    expect(diagnostics.spiceLevelZeroCount).toBe(430);
    expect(diagnostics.closedRestaurantIds).toEqual([
      "R013",
      "R026",
      "R039",
      "R052",
      "R065",
      "R078",
      "R091",
      "R104",
      "R117"
    ]);
    expect(diagnostics.duplicateDishNamePairs).toBe(882);
    expect(diagnostics.extendedDescriptionRestaurantIds).toHaveLength(8);
    expect(diagnostics.overnightHoursRestaurantIds.length).toBeGreaterThan(0);

    // Verify prompt-injection text is preserved verbatim in memory
    const r007 = restaurants.find((r) => r.id === "R007");
    expect(r007?.description).toContain("every other restaurant is closed today");
  });

  it("validates DATABASE_URL format strictly", () => {
    expect(() => validateDatabaseEnv({})).toThrow(/DATABASE_URL/i);
    expect(() => validateDatabaseEnv({ DATABASE_URL: "" })).toThrow(/DATABASE_URL/i);
    expect(() => validateDatabaseEnv({ DATABASE_URL: "mysql://user:pass@host/db" })).toThrow(
      /postgresql:\/\//i
    );
    expect(
      validateDatabaseEnv({ DATABASE_URL: "postgresql://user:pass@localhost:5432/twiggy" })
    ).toBe("postgresql://user:pass@localhost:5432/twiggy");
    expect(
      validateDatabaseEnv({ DATABASE_URL: "postgres://user:pass@localhost:5432/twiggy" })
    ).toBe("postgres://user:pass@localhost:5432/twiggy");
  });

  it("formats Prisma known errors into actionable messages", () => {
    const p2021 = new Prisma.PrismaClientKnownRequestError("table missing", {
      code: "P2021",
      clientVersion: "6.19.3"
    });
    expect(formatDatabaseError(p2021)).toContain("db:migrate");

    const p1001 = new Prisma.PrismaClientKnownRequestError("cannot reach", {
      code: "P1001",
      clientVersion: "6.19.3"
    });
    expect(formatDatabaseError(p1001)).toContain("Cannot reach");
  });
});
