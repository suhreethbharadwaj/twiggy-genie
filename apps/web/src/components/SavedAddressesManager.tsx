"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { SUPPORTED_CITIES } from "@twiggy/shared";
import {
  BriefcaseIcon,
  EditIcon,
  HomeIcon,
  MapPinIcon,
  PlusIcon,
  ShieldAlertIcon,
  TrashIcon,
  UsersIcon
} from "@/components/Icons";
import { addressesApi, type SavedAddressData } from "@/lib/api";

const LABEL_PRESETS = ["Home", "Work", "Friends", "Other"];

function LabelIcon({ label }: { label: string }) {
  const lower = label.toLowerCase();
  if (lower === "home") return <HomeIcon size={14} />;
  if (lower === "work") return <BriefcaseIcon size={14} />;
  if (lower === "friends") return <UsersIcon size={14} />;
  return <MapPinIcon size={14} />;
}

interface SavedAddressesManagerProps {
  onDefaultChanged?: () => Promise<void>;
}

export function SavedAddressesManager({ onDefaultChanged }: SavedAddressesManagerProps) {
  const [addresses, setAddresses] = useState<SavedAddressData[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState("Home");
  const [recipientName, setRecipientName] = useState("");
  const [phone, setPhone] = useState("");
  const [addressLine, setAddressLine] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAddresses = useCallback(async () => {
    try {
      const res = await addressesApi.list();
      setAddresses(res.addresses);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load saved addresses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAddresses();
  }, [loadAddresses]);

  function resetForm() {
    setEditingId(null);
    setLabel("Home");
    setRecipientName("");
    setPhone("");
    setAddressLine("");
    setCity("Bengaluru");
    setLat("");
    setLng("");
    setIsDefault(false);
    setShowForm(false);
  }

  function startEdit(addr: SavedAddressData) {
    setEditingId(addr.id);
    setLabel(addr.label);
    setRecipientName(addr.recipientName);
    setPhone(addr.phone ?? "");
    setAddressLine(addr.addressLine);
    setCity(addr.city);
    setLat(addr.lat !== null ? String(addr.lat) : "");
    setLng(addr.lng !== null ? String(addr.lng) : "");
    setIsDefault(addr.isDefault);
    setShowForm(true);
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = {
        label: label.trim() || "Home",
        recipientName: recipientName.trim(),
        phone: phone.trim() || null,
        addressLine: addressLine.trim(),
        city,
        lat: lat.trim() ? Number(lat) : null,
        lng: lng.trim() ? Number(lng) : null,
        isDefault
      };

      if (editingId) {
        await addressesApi.update(editingId, payload);
      } else {
        await addressesApi.create(payload);
      }

      resetForm();
      await loadAddresses();
      await onDefaultChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save address.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSetDefault(id: string) {
    setBusy(true);
    setError(null);
    try {
      await addressesApi.setDefault(id);
      await loadAddresses();
      await onDefaultChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not set default address.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setError(null);
    try {
      await addressesApi.remove(id);
      await loadAddresses();
      await onDefaultChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete address.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card-surface overflow-hidden rounded-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-gradient-to-r from-[#fffdf9] to-[#fff5ee] px-6 py-5 sm:px-8">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-primary)] ring-1 ring-orange-200/80">
            <MapPinIcon size={20} />
          </span>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-[var(--ink-primary)] sm:text-xl">
              Saved Addresses &amp; Recipients
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Save Home, Work, or Friends delivery addresses.
            </p>
          </div>
        </div>
        {!showForm && (
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            className="btn-brand inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
          >
            <PlusIcon size={14} />
            Add New Address
          </button>
        )}
      </div>

      <div className="p-6 sm:p-8">
        {error && (
          <p className="mb-4 flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            <ShieldAlertIcon size={14} />
            {error}
          </p>
        )}

        {showForm && (
          <form
            onSubmit={handleSubmit}
            className="animate-fade-in-up mb-6 space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-5"
          >
            <div className="flex flex-wrap gap-2">
              {LABEL_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setLabel(preset)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                    label === preset
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-primary-dark)] ring-2 ring-orange-100"
                      : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:bg-stone-50"
                  }`}
                >
                  <LabelIcon label={preset} />
                  {preset}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold text-[var(--ink-secondary)]">
                  Recipient Name *
                </label>
                <input
                  type="text"
                  required
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="e.g. Suhreeth / Mom / Office Desk"
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2 text-sm outline-none focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[var(--ink-secondary)]">
                  Phone (optional)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. 9876543210"
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2 text-sm outline-none focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[var(--ink-secondary)]">
                Full Address *
              </label>
              <input
                type="text"
                required
                minLength={5}
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                placeholder="House/Flat no., Street, Landmark"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2 text-sm outline-none focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="text-xs font-bold text-[var(--ink-secondary)]">City *</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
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
                  Latitude (for ETA)
                </label>
                <input
                  type="number"
                  step="any"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  placeholder="e.g. 12.9716"
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[var(--ink-secondary)]">
                  Longitude (for ETA)
                </label>
                <input
                  type="number"
                  step="any"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                  placeholder="e.g. 77.5946"
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ink-primary)]">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="h-4 w-4 accent-[var(--brand-primary)]"
              />
              Set as default delivery address
            </label>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="btn-brand rounded-xl px-5 py-2.5 text-xs font-bold"
              >
                {busy ? "Saving..." : editingId ? "Update Address" : "Save Address"}
              </button>
              <button
                type="button"
                onClick={resetForm}
                className="rounded-xl border border-[var(--border-subtle)] bg-white px-4 py-2.5 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-stone-50"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <p className="text-xs font-medium text-[var(--ink-muted)]">Loading saved addresses...</p>
        ) : addresses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-canvas)] p-8 text-center">
            <MapPinIcon size={22} className="mx-auto text-stone-400" />
            <p className="mt-2 text-sm font-bold text-[var(--ink-primary)]">
              No saved addresses yet
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Add your Home, Work, or Friends delivery profile for fast selection inside Genie Chat.
            </p>
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2">
            {addresses.map((addr) => (
              <div
                key={addr.id}
                className={`rounded-2xl border p-4 text-xs transition ${
                  addr.isDefault
                    ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]/50 shadow-xs"
                    : "border-[var(--border-subtle)] bg-white hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${
                        addr.isDefault
                          ? "bg-[var(--brand-primary)] text-white"
                          : "bg-stone-100 text-[var(--ink-secondary)]"
                      }`}
                    >
                      <LabelIcon label={addr.label} />
                    </span>
                    <div>
                      <p className="text-sm font-extrabold text-[var(--ink-primary)]">
                        {addr.label}
                      </p>
                      <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                        {addr.recipientName}
                      </p>
                    </div>
                  </div>
                  {addr.isDefault && (
                    <span className="rounded-full bg-[var(--brand-primary)] px-2.5 py-0.5 text-[10px] font-bold text-white">
                      Default
                    </span>
                  )}
                </div>

                <p className="mt-3 text-xs font-medium leading-relaxed text-[var(--ink-primary)]">
                  {addr.addressLine}
                </p>
                <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                  {addr.city}
                  {addr.phone ? ` · ${addr.phone}` : ""}
                  {addr.lat !== null && addr.lng !== null
                    ? ` · GPS ${addr.lat.toFixed(3)}, ${addr.lng.toFixed(3)}`
                    : ""}
                </p>

                <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                  {!addr.isDefault && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSetDefault(addr.id)}
                      className="rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-[11px] font-bold text-[var(--ink-primary)] transition hover:bg-stone-50"
                    >
                      Set Default
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => startEdit(addr)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition hover:bg-stone-50"
                  >
                    <EditIcon size={11} />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete(addr.id)}
                    className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-red-600 transition hover:bg-red-50"
                  >
                    <TrashIcon size={11} />
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
