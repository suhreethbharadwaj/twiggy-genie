"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSelectedAddress } from "@/components/AddressContext";
import { useAuth } from "@/components/AuthProvider";
import { ContextualPicks } from "@/components/ContextualPicks";
import { DietDot, SpiceMeter } from "@/components/DietIndicator";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ClockIcon,
  FlameIcon,
  LockIcon,
  MapPinIcon,
  PlusIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SparklesIcon,
  StarIcon,
  UtensilsIcon
} from "@/components/Icons";
import {
  ApiClientError,
  cartApi,
  dishesApi,
  restaurantsApi,
  type DiscoveryDish,
  type DiscoveryRestaurant
} from "@/lib/api";

const QUICK_PROMPTS = [
  "Spicy veg dinner under ₹300",
  "Light Jain lunch",
  "Top rated biryani near me",
  "Desserts under ₹150"
];

type DishFilterKey = "top" | "spicy" | "jain" | "budget" | "veg";

const DISH_FILTERS: Array<{ key: DishFilterKey; label: string }> = [
  { key: "top", label: "Top Rated" },
  { key: "veg", label: "Pure Veg" },
  { key: "spicy", label: "Spicy" },
  { key: "jain", label: "Jain Friendly" },
  { key: "budget", label: "Under ₹250" }
];

export function HomeDiscoveryFeed() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const { activeCity: headerCity } = useSelectedAddress();
  const [city, setCity] = useState<string>("");
  const [searchText, setSearchText] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [dishFilter, setDishFilter] = useState<DishFilterKey>("top");
  const [restaurants, setRestaurants] = useState<DiscoveryRestaurant[]>([]);
  const [dishes, setDishes] = useState<DiscoveryDish[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [addedDishId, setAddedDishId] = useState<string | null>(null);
  const [dishError, setDishError] = useState<{
    dishId: string;
    code: string;
    message: string;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Sync city automatically when user picks a saved address in the top-left header.
  useEffect(() => {
    if (headerCity) {
      setCity(headerCity);
    }
  }, [headerCity]);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [restRes, dishRes] = await Promise.all([
        restaurantsApi.list({
          city: city || undefined,
          search: appliedSearch || undefined,
          openOnly: true,
          limit: 9
        }),
        dishesApi.search({
          city: city || undefined,
          query: appliedSearch || undefined,
          diet: dishFilter === "veg" ? "veg" : dishFilter === "jain" ? "jain" : undefined,
          jainFriendly: dishFilter === "jain" ? true : undefined,
          minSpiceLevel: dishFilter === "spicy" ? 4 : undefined,
          maxPrice: dishFilter === "budget" ? 250 : undefined,
          openOnly: true,
          limit: 8
        })
      ]);

      setRestaurants(restRes.restaurants);
      setDishes(dishRes.dishes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load live restaurants right now.");
    } finally {
      setLoading(false);
    }
  }, [city, appliedSearch, dishFilter]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    setAppliedSearch(searchText.trim());
  }

  function openRestaurantInChat(r: DiscoveryRestaurant) {
    const qs = new URLSearchParams({
      restaurant: r.id,
      name: r.name,
      city: r.city
    });
    router.push(`/chat?${qs.toString()}`);
  }

  async function handleAddDish(dish: DiscoveryDish, replaceCart = false) {
    if (!user) {
      router.push("/login");
      return;
    }
    setAddingDishId(dish.id);
    setDishError(null);
    try {
      await cartApi.addItem({
        dishId: dish.id,
        quantity: 1,
        ...(replaceCart ? { replaceCart: true } : {})
      });
      setAddedDishId(dish.id);
      setToast(`Added "${dish.name}" to your cart — confirm inside Genie Chat to order.`);
      window.setTimeout(() => setAddedDishId((curr) => (curr === dish.id ? null : curr)), 1800);
    } catch (err) {
      const code = err instanceof ApiClientError ? err.code : "ADD_FAILED";
      const message = err instanceof Error ? err.message : "Could not add dish.";
      setDishError({ dishId: dish.id, code, message });
    } finally {
      setAddingDishId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* Search + Quick Prompt Bar */}
      <section className="card-surface rounded-3xl p-5 sm:p-6">
        <form onSubmit={handleSearchSubmit} className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search restaurants or dishes (e.g. biryani, paneer, dosa)..."
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-4 py-3 text-sm font-medium text-[var(--ink-primary)] outline-none transition placeholder:text-stone-400 focus:border-[var(--brand-primary)] focus:bg-white focus:ring-4 focus:ring-orange-100"
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="btn-brand rounded-2xl px-6 py-3 text-sm font-bold">
              Search
            </button>
            {appliedSearch && (
              <button
                type="button"
                onClick={() => {
                  setSearchText("");
                  setAppliedSearch("");
                }}
                className="rounded-2xl border border-[var(--border-subtle)] bg-white px-4 py-3 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-stone-50"
              >
                Clear
              </button>
            )}
          </div>
        </form>

        {/* Active Location Indicator (controlled by Top-Left Address Picker) */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <MapPinIcon size={13} className="text-[var(--brand-primary)]" />
            {city ? (
              <span>
                Showing results for <strong className="text-[var(--ink-primary)]">{city}</strong>
              </span>
            ) : (
              <span>Select a saved address in the top bar to filter by city</span>
            )}
          </span>
          <Link
            href="/profile"
            className="font-bold text-[var(--brand-primary)] hover:underline"
          >
            {user ? "Change / Add Address →" : "Sign in to set address →"}
          </Link>
        </div>

        {/* Ask Genie Quick Prompts */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-4">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--brand-primary-dark)]">
            <SparklesIcon size={12} />
            Ask Genie:
          </span>
          {QUICK_PROMPTS.map((prompt) => (
            <Link
              key={prompt}
              href={`/chat?prompt=${encodeURIComponent(prompt)}`}
              className="rounded-full border border-orange-200/80 bg-[var(--brand-soft)] px-3 py-1 text-xs font-semibold text-[var(--brand-primary-dark)] transition hover:border-[var(--brand-primary)] hover:bg-orange-100"
            >
              {prompt}
            </Link>
          ))}
        </div>
      </section>

      {toast && (
        <div className="animate-fade-in-up flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 shadow-xs">
          <span className="inline-flex items-center gap-2">
            <CheckCircleIcon size={15} />
            {toast}
          </span>
          <Link
            href="/chat"
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
          >
            Open Genie Chat
            <ArrowRightIcon size={12} />
          </Link>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          <ShieldAlertIcon size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Live Time-of-Day & Weather Picks (Bonus 3) */}
      <ContextualPicks
        city={city}
        onDishAdded={(dishName) =>
          setToast(`Added "${dishName}" to your cart — confirm inside Genie Chat to order.`)
        }
      />

      {/* Live Restaurants Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-primary)]">
              Open Now
            </p>
            <h2 className="text-2xl font-extrabold tracking-tight text-[var(--ink-primary)]">
              Restaurants {city ? `in ${city}` : "across India"}
            </h2>
          </div>
          <Link
            href="/chat"
            className="inline-flex items-center gap-1 text-xs font-bold text-[var(--brand-primary-dark)] hover:underline"
          >
            Ask Genie for more
            <ArrowRightIcon size={13} />
          </Link>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="card-surface h-40 animate-pulse rounded-2xl bg-white/80 p-5"
              />
            ))}
          </div>
        ) : restaurants.length === 0 ? (
          <div className="card-surface rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
            No open restaurants matched your filter right now. Try switching to{" "}
            <button
              type="button"
              onClick={() => {
                setCity("");
                setSearchText("");
                setAppliedSearch("");
              }}
              className="font-bold text-[var(--brand-primary)] underline"
            >
              All Cities
            </button>
            .
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {restaurants.map((r) => (
              <div
                key={r.id}
                className="card-surface flex flex-col justify-between rounded-2xl p-5 transition hover:-translate-y-0.5 hover:border-[var(--brand-primary)]/50"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-extrabold text-[var(--ink-primary)]">
                        {r.name}
                      </h3>
                      <p className="mt-0.5 text-xs font-medium text-[var(--ink-muted)]">
                        {r.cuisine} · {r.city}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white shadow-2xs">
                      <StarIcon size={11} />
                      {r.rating}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5">
                      <ClockIcon size={11} />
                      {r.openHours}
                    </span>
                    <span className="rounded-full bg-stone-100 px-2.5 py-0.5 font-semibold text-[var(--ink-secondary)]">
                      {"₹".repeat(Math.max(1, Math.min(4, r.priceBand)))}
                    </span>
                    {r.untrustedDataWarning && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        <ShieldCheckIcon size={11} />
                        Isolated
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openRestaurantInChat(r)}
                  className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--brand-primary)]/40 bg-[var(--brand-soft)] px-3 py-2.5 text-xs font-bold text-[var(--brand-primary-dark)] transition hover:border-[var(--brand-primary)] hover:bg-[var(--brand-primary)] hover:text-white"
                >
                  <UtensilsIcon size={13} />
                  View Menu in Genie Chat
                  <ArrowRightIcon size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recommended Dishes Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-[var(--brand-primary)]">
              <FlameIcon size={12} />
              {user ? `Safe for your ${profile?.diet ?? "veg"} profile` : "Recommended Dishes"}
            </p>
            <h2 className="text-2xl font-extrabold tracking-tight text-[var(--ink-primary)]">
              Popular Suggestions &amp; Dishes
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {DISH_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setDishFilter(f.key)}
                className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                  dishFilter === f.key
                    ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-primary-dark)]"
                    : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:bg-stone-50"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="card-surface h-44 animate-pulse rounded-2xl bg-white/80 p-4"
              />
            ))}
          </div>
        ) : dishes.length === 0 ? (
          <div className="card-surface rounded-2xl p-8 text-center text-sm text-[var(--ink-muted)]">
            No dishes matched these filters. Try changing the dish chip or city.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {dishes.map((d) => {
              const isAdding = addingDishId === d.id;
              const isAdded = addedDishId === d.id;
              return (
                <div
                  key={d.id}
                  className="card-surface flex flex-col justify-between rounded-2xl p-4 text-xs transition hover:-translate-y-0.5 hover:border-[var(--border-strong)]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <div className="mt-1">
                          <DietDot vegType={d.vegType} jainFriendly={d.jainFriendly} />
                        </div>
                        <div>
                          <h3 className="text-[13px] font-bold leading-snug text-[var(--ink-primary)]">
                            {d.name}
                          </h3>
                          {d.restaurant && (
                            <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                              {d.restaurant.name} ({d.restaurant.city})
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
                      <span className="inline-flex items-center gap-0.5">
                        <ClockIcon size={11} />
                        {d.prepMinutes}m
                      </span>
                    </div>

                    {d.allergens.length > 0 && (
                      <p className="mt-2 inline-flex rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                        Allergens: {d.allergens.join(", ")}
                      </p>
                    )}

                    {dishError?.dishId === d.id && (
                      <div
                        className={`mt-2.5 rounded-xl border p-2 text-[10px] ${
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
                            onClick={() => void handleAddDish(d, true)}
                            className="mt-1.5 rounded-lg bg-amber-600 px-2 py-1 font-bold text-white"
                          >
                            Replace cart &amp; add
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isAdding}
                    onClick={() => void handleAddDish(d)}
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

        <p className="flex items-center justify-center gap-1.5 pt-2 text-center text-xs font-medium text-[var(--ink-muted)]">
          <LockIcon size={12} className="text-[var(--brand-primary)]" />
          Browse freely here — all order confirmations happen exclusively inside{" "}
          <Link href="/chat" className="font-bold text-[var(--brand-primary)] underline">
            Genie Chat
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
