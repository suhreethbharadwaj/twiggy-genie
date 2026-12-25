"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { DIET_TYPES, SUPPORTED_ALLERGENS, SUPPORTED_CITIES } from "@twiggy/shared";
import { useAuth } from "@/components/AuthProvider";
import { SavedAddressesManager } from "@/components/SavedAddressesManager";
import { profileApi } from "@/lib/api";

export default function ProfilePage() {
  const { user, profile, loading, refreshProfile } = useAuth();
  const [diet, setDiet] = useState<"veg" | "egg" | "nonveg" | "jain">("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [defaultCity, setDefaultCity] = useState("");
  const [defaultAddress, setDefaultAddress] = useState("");
  const [budget, setBudget] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState<"en" | "hinglish">("en");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDiet(profile.diet);
      setAllergens(profile.allergens);
      setDefaultCity(profile.defaultCity ?? "");
      setDefaultAddress(profile.defaultAddress ?? "");
      setBudget(profile.budgetPerOrderInr ? String(profile.budgetPerOrderInr) : "");
      setPreferredLanguage(profile.preferredLanguage);
    }
  }, [profile]);

  if (loading) {
    return <p className="py-12 text-center text-sm text-[var(--ink-muted)]">Loading profile...</p>;
  }

  if (!user) {
    return (
      <div className="mx-auto mt-10 max-w-md rounded-2xl border border-[var(--border-subtle)] bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold text-[var(--ink-primary)]">Sign in required</h1>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          Log in to configure your diet, allergen exclusions, and delivery defaults.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-block rounded-xl bg-[var(--brand-primary)] px-5 py-2.5 text-sm font-semibold text-white"
        >
          Log in
        </Link>
      </div>
    );
  }

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await profileApi.update({
        diet,
        allergens,
        defaultCity: defaultCity || null,
        defaultAddress: defaultAddress.trim() || null,
        budgetPerOrderInr: budget.trim() ? Number(budget) : null,
        preferredLanguage
      });
      await refreshProfile();
      setMessage("Profile saved! Genie and backend guardrails now enforce these preferences.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm sm:p-8">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--ink-primary)]">Dietary Profile & Safety</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            {user.name} ({user.email})
          </p>
        </div>
        <Link
          href="/chat"
          className="rounded-xl bg-orange-50 px-3.5 py-2 text-xs font-semibold text-[var(--brand-primary-dark)] hover:bg-orange-100"
        >
          Open Genie Chat →
        </Link>
      </div>

      <form onSubmit={handleSave} className="mt-6 space-y-6">
        <div>
          <label className="text-sm font-semibold text-[var(--ink-primary)]">
            Dietary Preference
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {DIET_TYPES.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setDiet(option)}
                className={`rounded-xl border px-3 py-2.5 text-sm font-medium capitalize transition ${
                  diet === option
                    ? "border-[var(--brand-primary)] bg-orange-50 text-[var(--brand-primary-dark)]"
                    : "border-[var(--border-subtle)] bg-white text-[var(--ink-muted)] hover:bg-stone-50"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-sm font-semibold text-[var(--ink-primary)]">
            Allergen Exclusions (Hard Backend Block)
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {SUPPORTED_ALLERGENS.map((item) => {
              const active = allergens.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleAllergen(item)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium capitalize transition ${
                    active
                      ? "border-red-400 bg-red-50 text-red-800"
                      : "border-[var(--border-subtle)] bg-white text-[var(--ink-muted)] hover:bg-stone-50"
                  }`}
                >
                  {active ? "✕ " : "+ "}
                  {item.replace("_", " ")}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-semibold text-[var(--ink-muted)]">Default City</label>
            <select
              value={defaultCity}
              onChange={(e) => setDefaultCity(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--brand-primary)]"
            >
              <option value="">Any city</option>
              {SUPPORTED_CITIES.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-[var(--ink-muted)]">
              Max Budget per Order (₹)
            </label>
            <input
              type="number"
              min={1}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="Optional (e.g. 500)"
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] px-3 py-2.5 text-sm outline-none focus:border-[var(--brand-primary)]"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-[var(--ink-muted)]">Default Address</label>
          <input
            type="text"
            value={defaultAddress}
            onChange={(e) => setDefaultAddress(e.target.value)}
            placeholder="e.g. 12 MG Road, Indiranagar, Bengaluru"
            className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--brand-primary)]"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-[var(--ink-muted)]">
            Preferred Language
          </label>
          <div className="mt-2 flex gap-2">
            {(["en", "hinglish"] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setPreferredLanguage(lang)}
                className={`rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                  preferredLanguage === lang
                    ? "border-[var(--brand-primary)] bg-orange-50 text-[var(--brand-primary-dark)]"
                    : "border-[var(--border-subtle)] bg-white text-[var(--ink-muted)]"
                }`}
              >
                {lang === "en" ? "English" : "Hinglish"}
              </button>
            ))}
          </div>
        </div>

        {message && (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {message}
          </p>
        )}
        {error && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[var(--brand-primary)] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--brand-primary-dark)] disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save Profile"}
        </button>
      </form>
    </div>

    <SavedAddressesManager onDefaultChanged={refreshProfile} />
    </div>
  );
}
