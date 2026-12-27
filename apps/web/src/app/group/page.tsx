"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { SUPPORTED_CITIES } from "@twiggy/shared";
import { useAuth } from "@/components/AuthProvider";
import {
  ArrowRightIcon,
  LockIcon,
  PlusIcon,
  ShieldAlertIcon,
  UsersIcon
} from "@/components/Icons";
import {
  groupOrdersApi,
  restaurantsApi,
  type DiscoveryRestaurant,
  type GroupOrderSummary
} from "@/lib/api";

export default function GroupOrdersPage() {
  const router = useRouter();
  const { user, profile, loading } = useAuth();
  const [groups, setGroups] = useState<GroupOrderSummary[]>([]);
  const [restaurants, setRestaurants] = useState<DiscoveryRestaurant[]>([]);
  const [city, setCity] = useState("Bengaluru");
  const [selectedRestaurantId, setSelectedRestaurantId] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.defaultCity) {
      setCity(profile.defaultCity);
    }
  }, [profile?.defaultCity]);

  const loadGroups = useCallback(async () => {
    if (!user) return;
    try {
      const res = await groupOrdersApi.list();
      setGroups(res.groupOrders);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load group orders.");
    }
  }, [user]);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    restaurantsApi
      .list({ city, openOnly: true, limit: 30 })
      .then((res) => {
        setRestaurants(res.restaurants);
        if (res.restaurants.length > 0) {
          setSelectedRestaurantId(res.restaurants[0]!.id);
        } else {
          setSelectedRestaurantId("");
        }
      })
      .catch(() => setRestaurants([]));
  }, [city]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!selectedRestaurantId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await groupOrdersApi.create(selectedRestaurantId);
      router.push(`/group/${encodeURIComponent(res.groupOrder.inviteCode)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group order.");
    } finally {
      setBusy(false);
    }
  }

  function handleJoin(e: FormEvent) {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (!clean) return;
    router.push(`/group/${encodeURIComponent(clean)}`);
  }

  if (loading) {
    return <p className="py-12 text-center text-sm text-[var(--ink-muted)]">Loading...</p>;
  }

  if (!user) {
    return (
      <div className="card-surface mx-auto mt-10 max-w-md rounded-3xl p-8 text-center">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
          <LockIcon size={22} />
        </span>
        <h1 className="mt-4 text-xl font-extrabold text-[var(--ink-primary)]">
          Sign in for Group Orders
        </h1>
        <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
          Share a link with friends so everyone can add items to one cart.
        </p>
        <Link href="/login" className="btn-brand mt-5 inline-flex rounded-2xl px-6 py-2.5 text-sm font-bold">
          Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-primary)]">
          Group Ordering
        </p>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
          Order together with friends
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Create a shared link, let friends add their dishes, then finalize inside Genie Chat.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          <ShieldAlertIcon size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {/* Create Group Order */}
        <form onSubmit={handleCreate} className="card-surface space-y-4 rounded-3xl p-6">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
              <PlusIcon size={18} />
            </span>
            <h2 className="text-base font-extrabold text-[var(--ink-primary)]">
              Start a Group Order
            </h2>
          </div>

          <div>
            <label className="text-xs font-bold text-[var(--ink-secondary)]">City</label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--brand-primary)]"
            >
              {SUPPORTED_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-bold text-[var(--ink-secondary)]">
              Open Restaurant
            </label>
            <select
              value={selectedRestaurantId}
              onChange={(e) => setSelectedRestaurantId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--brand-primary)]"
            >
              {restaurants.length === 0 ? (
                <option value="">No open restaurants right now</option>
              ) : (
                restaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.cuisine} · ★ {r.rating})
                  </option>
                ))
              )}
            </select>
          </div>

          <button
            type="submit"
            disabled={busy || !selectedRestaurantId}
            className="btn-brand flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold"
          >
            <UsersIcon size={16} />
            {busy ? "Creating link..." : "Create Shareable Group Link"}
          </button>
        </form>

        {/* Join via Code */}
        <form onSubmit={handleJoin} className="card-surface flex flex-col justify-between space-y-4 rounded-3xl p-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <UsersIcon size={18} />
              </span>
              <h2 className="text-base font-extrabold text-[var(--ink-primary)]">
                Join a Friend&apos;s Order
              </h2>
            </div>

            <div>
              <label className="text-xs font-bold text-[var(--ink-secondary)]">
                Invite Code
              </label>
              <input
                type="text"
                required
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="e.g. TWG-A7K2BC"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 font-mono text-sm uppercase outline-none focus:border-[var(--brand-primary)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!joinCode.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--brand-primary)] bg-[var(--brand-soft)] px-4 py-3 text-sm font-bold text-[var(--brand-primary-dark)] transition hover:bg-[var(--brand-primary)] hover:text-white disabled:opacity-40"
          >
            <span>Join Group Cart</span>
            <ArrowRightIcon size={15} />
          </button>
        </form>
      </div>

      {/* Existing Group Orders */}
      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-[var(--ink-primary)]">
          Your Group Orders ({groups.length})
        </h2>

        {groups.length === 0 ? (
          <div className="card-surface rounded-2xl p-8 text-center text-xs text-[var(--ink-muted)]">
            No group orders yet. Start one above and share the link with your friends!
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {groups.map((g) => (
              <Link
                key={g.id}
                href={`/group/${encodeURIComponent(g.inviteCode)}`}
                className="card-surface flex items-center justify-between gap-3 rounded-2xl p-4 transition hover:-translate-y-0.5 hover:border-[var(--brand-primary)]/50"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-extrabold text-[var(--ink-primary)]">
                      {g.restaurant?.name ?? "Restaurant"}
                    </p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        g.status === "OPEN"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-stone-100 text-stone-600"
                      }`}
                    >
                      {g.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    Code: <code className="font-mono font-bold">{g.inviteCode}</code> ·{" "}
                    {g.memberCount} member(s) · {g.itemCount} item(s)
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-extrabold text-[var(--ink-primary)]">
                    ₹{g.subtotalInr}
                  </p>
                  <span className="text-[11px] font-bold text-[var(--brand-primary)]">
                    Open →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
