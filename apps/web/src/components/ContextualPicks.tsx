"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { DietDot, SpiceMeter } from "@/components/DietIndicator";
import {
  CheckCircleIcon,
  ClockIcon,
  CloudRainIcon,
  MapPinIcon,
  PlusIcon,
  StarIcon,
  SunIcon
} from "@/components/Icons";
import { ApiClientError, cartApi, dishesApi, type DiscoveryDish } from "@/lib/api";

const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 }
};

interface MealContext {
  slotLabel: string;
  slotSubtitle: string;
  query?: string;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
}

function getIstMealContext(): MealContext & { istTimeText: string } {
  const now = new Date();
  const hourStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false
  }).format(now);
  const istTimeText = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true
  }).format(now);
  const hour = Number(hourStr) % 24;

  if (hour >= 6 && hour < 11) {
    return {
      istTimeText,
      slotLabel: "Breakfast Picks",
      slotSubtitle: "Fresh morning favourites",
      maxSpiceLevel: 2
    };
  }
  if (hour >= 11 && hour < 16) {
    return {
      istTimeText,
      slotLabel: "Lunch Specials",
      slotSubtitle: "Filling midday bowls & thalis",
      minSpiceLevel: 1
    };
  }
  if (hour >= 16 && hour < 19) {
    return {
      istTimeText,
      slotLabel: "Evening Cravings",
      slotSubtitle: "Quick snacks & comforting bites"
    };
  }
  if (hour >= 19 || hour < 2) {
    return {
      istTimeText,
      slotLabel: "Dinner Favourites",
      slotSubtitle: "Hot, satisfying night-time meals",
      minSpiceLevel: 2
    };
  }
  return {
    istTimeText,
    slotLabel: "Late-Night Bites",
    slotSubtitle: "Open overnight right now"
  };
}

interface WeatherInfo {
  tempC: number;
  condition: "rainy" | "cool" | "hot" | "pleasant";
  label: string;
}

function classifyWeather(tempC: number, code: number): WeatherInfo {
  if (code >= 51) {
    return { tempC, condition: "rainy", label: "Rainy" };
  }
  if (tempC < 22) {
    return { tempC, condition: "cool", label: "Cool" };
  }
  if (tempC > 32) {
    return { tempC, condition: "hot", label: "Warm / Hot" };
  }
  return { tempC, condition: "pleasant", label: "Pleasant" };
}

export function ContextualPicks({
  city,
  onDishAdded
}: {
  city: string;
  onDishAdded?: (dishName: string) => void;
}) {
  const router = useRouter();
  const { user, profile } = useAuth();
  const activeCity = city || profile?.defaultCity || "Bengaluru";

  const [weather, setWeather] = useState<WeatherInfo | null>(null);
  const [meal, setMeal] = useState<MealContext & { istTimeText: string }>(() => getIstMealContext());
  const [dishes, setDishes] = useState<DiscoveryDish[]>([]);
  const [loading, setLoading] = useState(true);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [dishError, setDishError] = useState<{
    dishId: string;
    code: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    setMeal(getIstMealContext());
  }, [activeCity]);

  useEffect(() => {
    let cancelled = false;
    const coords = CITY_COORDS[activeCity] ?? CITY_COORDS.Bengaluru!;

    async function load() {
      setLoading(true);
      let currentWeather: WeatherInfo | null = null;
      try {
        const wRes = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}&current=temperature_2m,weather_code`,
          { cache: "no-store" }
        );
        if (wRes.ok) {
          const wJson = (await wRes.json()) as {
            current?: { temperature_2m?: number; weather_code?: number };
          };
          if (typeof wJson.current?.temperature_2m === "number") {
            currentWeather = classifyWeather(
              Math.round(wJson.current.temperature_2m),
              wJson.current.weather_code ?? 0
            );
          }
        }
      } catch {
        // Weather API unavailable — fall back gracefully to time-of-day only.
      }

      if (!cancelled) {
        setWeather(currentWeather);
      }

      const contextMeal = getIstMealContext();
      let minSpice = contextMeal.minSpiceLevel;
      let maxSpice = contextMeal.maxSpiceLevel;

      if (currentWeather?.condition === "rainy") {
        minSpice = 3;
        maxSpice = undefined;
      } else if (currentWeather?.condition === "cool") {
        minSpice = Math.max(minSpice ?? 0, 2);
        maxSpice = undefined;
      } else if (currentWeather?.condition === "hot") {
        minSpice = undefined;
        maxSpice = 2;
      }

      try {
        const res = await dishesApi.search({
          city: activeCity,
          minSpiceLevel: minSpice,
          maxSpiceLevel: maxSpice,
          openOnly: true,
          limit: 4
        });
        if (!cancelled) {
          setDishes(res.dishes);
        }
      } catch {
        if (!cancelled) {
          setDishes([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [activeCity]);

  async function handleAdd(dish: DiscoveryDish, replaceCart = false) {
    if (!user) {
      router.push("/login");
      return;
    }
    setAddingId(dish.id);
    setDishError(null);
    try {
      await cartApi.addItem({
        dishId: dish.id,
        quantity: 1,
        ...(replaceCart ? { replaceCart: true } : {})
      });
      setAddedId(dish.id);
      onDishAdded?.(dish.name);
      window.setTimeout(() => setAddedId((c) => (c === dish.id ? null : c)), 1600);
    } catch (err) {
      setDishError({
        dishId: dish.id,
        code: err instanceof ApiClientError ? err.code : "ADD_FAILED",
        message: err instanceof Error ? err.message : "Could not add dish."
      });
    } finally {
      setAddingId(null);
    }
  }

  const moodTag =
    weather?.condition === "rainy"
      ? "Rainy-day spicy comfort"
      : weather?.condition === "cool"
        ? "Warm picks for cool weather"
        : weather?.condition === "hot"
          ? "Light, cooling picks"
          : meal.slotSubtitle;

  return (
    <section className="card-surface overflow-hidden rounded-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-gradient-to-r from-[#fff6ef] via-[#fffbf6] to-white px-5 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl border shadow-xs ${
              weather?.condition === "rainy"
                ? "border-sky-200 bg-sky-50 text-sky-700"
                : weather?.condition === "cool"
                  ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                  : "border-amber-200 bg-amber-50 text-amber-700"
            }`}
          >
            {weather?.condition === "rainy" ? <CloudRainIcon size={19} /> : <SunIcon size={19} />}
          </span>
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-[var(--ink-primary)] sm:text-lg">
              {meal.slotLabel} Right Now
            </h2>
            <p className="text-xs font-medium text-[var(--ink-muted)]">{moodTag}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-white px-3 py-1 text-[var(--ink-secondary)]">
            <ClockIcon size={12} className="text-[var(--brand-primary)]" />
            {meal.istTimeText} IST
          </span>
          {weather && (
            <span className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-[var(--brand-soft)] px-3 py-1 text-[var(--brand-primary-dark)]">
              {weather.condition === "rainy" ? <CloudRainIcon size={12} /> : <SunIcon size={12} />}
              {weather.tempC}°C · {weather.label}
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-white px-3 py-1 text-[var(--ink-secondary)]">
            <MapPinIcon size={11} className="text-[var(--brand-primary)]" />
            {activeCity}
          </span>
        </div>
      </div>

      <div className="p-5 sm:p-6">
        {loading ? (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-36 animate-pulse rounded-2xl bg-[var(--surface-canvas)]" />
            ))}
          </div>
        ) : dishes.length === 0 ? (
          <p className="py-4 text-center text-xs text-[var(--ink-muted)]">
            No matching contextual dishes open right now in {activeCity}.
          </p>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {dishes.map((d) => {
              const isAdding = addingId === d.id;
              const isAdded = addedId === d.id;
              return (
                <div
                  key={d.id}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[#fffdf9] p-4 text-xs transition hover:-translate-y-0.5 hover:border-[var(--brand-primary)]/40 hover:shadow-sm"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <div className="mt-1">
                          <DietDot vegType={d.vegType} jainFriendly={d.jainFriendly} />
                        </div>
                        <div>
                          <p className="text-[13px] font-bold leading-snug text-[var(--ink-primary)]">
                            {d.name}
                          </p>
                          {d.restaurant && (
                            <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                              {d.restaurant.name}
                            </p>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 text-sm font-extrabold text-[var(--ink-primary)]">
                        ₹{d.price}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                      <SpiceMeter level={d.spiceLevel} />
                      <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                        <StarIcon size={10} />
                        {d.rating}
                      </span>
                    </div>

                    {dishError?.dishId === d.id && (
                      <div
                        className={`mt-2 rounded-xl border p-2 text-[10px] ${
                          dishError.code === "RESTAURANT_CONFLICT"
                            ? "border-amber-300 bg-amber-50 text-amber-900"
                            : "border-red-200 bg-red-50 text-red-800"
                        }`}
                      >
                        <p className="font-semibold">
                          {dishError.code === "RESTAURANT_CONFLICT"
                            ? "Cart has items from another restaurant."
                            : dishError.message}
                        </p>
                        {dishError.code === "RESTAURANT_CONFLICT" && (
                          <button
                            type="button"
                            onClick={() => void handleAdd(d, true)}
                            className="mt-1 rounded-lg bg-amber-600 px-2 py-0.5 font-bold text-white"
                          >
                            Replace &amp; add
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isAdding}
                    onClick={() => void handleAdd(d)}
                    className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition disabled:opacity-50 ${
                      isAdded
                        ? "border-emerald-300 bg-emerald-600 text-white"
                        : "border-[var(--brand-primary)]/40 bg-[var(--brand-soft)] text-[var(--brand-primary-dark)] hover:border-[var(--brand-primary)] hover:bg-[var(--brand-primary)] hover:text-white"
                    }`}
                  >
                    {isAdded ? (
                      <>
                        <CheckCircleIcon size={13} />
                        Added
                      </>
                    ) : isAdding ? (
                      "Adding..."
                    ) : (
                      <>
                        <PlusIcon size={13} />
                        Add to cart
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
