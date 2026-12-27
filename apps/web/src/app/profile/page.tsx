"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { DIET_TYPES, SUPPORTED_ALLERGENS, SUPPORTED_CITIES } from "@twiggy/shared";
import { useSelectedAddress } from "@/components/AddressContext";
import { useAuth } from "@/components/AuthProvider";
import { DietDot } from "@/components/DietIndicator";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  LockIcon,
  ShieldAlertIcon,
  ShieldCheckIcon
} from "@/components/Icons";
import { SavedAddressesManager } from "@/components/SavedAddressesManager";
import { profileApi } from "@/lib/api";

export default function ProfilePage() {
  const { user, profile, loading, refreshProfile } = useAuth();
  const { refreshAddresses } = useSelectedAddress();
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
    return (
      <p className="py-12 text-center text-sm font-medium text-[var(--ink-muted)]">
        Loading profile...
      </p>
    );
  }

  if (!user) {
    return (
      <div className="card-surface mx-auto mt-10 max-w-md rounded-3xl p-8 text-center">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
          <LockIcon size={22} />
        </span>
        <h1 className="mt-4 text-xl font-extrabold text-[var(--ink-primary)]">Sign in required</h1>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          Log in to configure your diet, allergen exclusions, and delivery profiles.
        </p>
        <Link href="/login" className="btn-brand mt-5 inline-flex rounded-2xl px-6 py-2.5 text-sm font-bold">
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
    if (!defaultCity) {
      setError("Please select your city to save your profile.");
      return;
    }
    if (defaultAddress.trim().length < 5) {
      setError("Please enter your delivery address (at least 5 characters) to save your profile.");
      return;
    }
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
      await refreshAddresses();
      setMessage("Profile saved! Genie and backend guardrails now enforce these preferences.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Dietary Profile Card */}
      <div className="card-surface overflow-hidden rounded-3xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-gradient-to-r from-[#fffdf9] to-[#fff5ee] px-6 py-5 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80">
              <ShieldCheckIcon size={22} />
            </span>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-[var(--ink-primary)] sm:text-2xl">
                Dietary Profile &amp; Safety
              </h1>
              <p className="text-xs font-medium text-[var(--ink-muted)]">
                Set your diet, allergies, and default city.
              </p>
            </div>
          </div>
          <Link
            href="/chat"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-soft)] px-4 py-2 text-xs font-bold text-[var(--brand-primary-dark)] ring-1 ring-orange-200/80 transition hover:bg-orange-100"
          >
            Open Genie Chat
            <ArrowRightIcon size={13} />
          </Link>
        </div>

        <form onSubmit={handleSave} className="space-y-6 p-6 sm:p-8">
          {/* Diet selector */}
          <div>
            <label className="text-sm font-bold text-[var(--ink-primary)]">Dietary Preference</label>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Enforced strictly during dish discovery, cart additions, and checkout previews.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {DIET_TYPES.map((option) => {
                const active = diet === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setDiet(option)}
                    className={`flex items-center justify-center gap-2 rounded-2xl border px-3.5 py-3 text-sm font-bold capitalize transition ${
                      active
                        ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-primary-dark)] shadow-xs ring-2 ring-orange-100"
                        : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:bg-stone-50"
                    }`}
                  >
                    <DietDot vegType={option} jainFriendly={option === "jain"} />
                    {option}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Allergen exclusions */}
          <div>
            <label className="text-sm font-bold text-[var(--ink-primary)]">
              Allergen Exclusions{" "}
              <span className="ml-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700">
                Hard Backend Block
              </span>
            </label>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Tap any allergens to exclude — matching dishes are blocked server-side.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {SUPPORTED_ALLERGENS.map((item) => {
                const active = allergens.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleAllergen(item)}
                    className={`rounded-full border px-4 py-1.5 text-xs font-bold capitalize transition ${
                      active
                        ? "border-red-400 bg-red-50 text-red-800 shadow-2xs ring-2 ring-red-100"
                        : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-stone-50"
                    }`}
                  >
                    {active ? "✕ " : "+ "}
                    {item.replace("_", " ")}
                  </button>
                );
              })}
            </div>
          </div>

          {/* City + Budget */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold text-[var(--ink-secondary)]">
                City <span className="text-red-600">*</span>
              </label>
              <select
                required
                value={defaultCity}
                onChange={(e) => setDefaultCity(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-sm font-medium outline-none transition focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
              >
                <option value="">Select city...</option>
                {SUPPORTED_CITIES.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-[var(--ink-secondary)]">
                Max Budget per Order (₹)
              </label>
              <input
                type="number"
                min={1}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="Optional (e.g. 500)"
                className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-sm font-medium outline-none transition focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-[var(--ink-secondary)]">
              Delivery Address <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              minLength={5}
              value={defaultAddress}
              onChange={(e) => setDefaultAddress(e.target.value)}
              placeholder="e.g. 12 MG Road, Indiranagar, Bengaluru"
              className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
            />
          </div>

          {/* Language */}
          <div>
            <label className="text-xs font-bold text-[var(--ink-secondary)]">
              Preferred Chat Language
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {(["en", "hinglish"] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setPreferredLanguage(lang)}
                  className={`rounded-xl border px-5 py-2 text-xs font-bold transition ${
                    preferredLanguage === lang
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-primary-dark)] ring-2 ring-orange-100"
                      : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:bg-stone-50"
                  }`}
                >
                  {lang === "en" ? "English" : "Hinglish (English + Hindi)"}
                </button>
              ))}
            </div>
          </div>

          {message && (
            <p className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
              <CheckCircleIcon size={15} />
              {message}
            </p>
          )}
          {error && (
            <p className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
              <ShieldAlertIcon size={15} />
              {error}
            </p>
          )}

          <button type="submit" disabled={saving} className="btn-brand rounded-2xl px-7 py-3 text-sm font-bold">
            {saving ? "Saving..." : "Save Safety Profile"}
          </button>
        </form>
      </div>

      <SavedAddressesManager
        onDefaultChanged={async () => {
          await refreshProfile();
          await refreshAddresses();
        }}
      />
    </div>
  );
}
