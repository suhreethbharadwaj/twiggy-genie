"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { SUPPORTED_CITIES } from "@twiggy/shared";
import { addressesApi, type SavedAddressData } from "@/lib/api";

const LABEL_PRESETS = ["Home", "Work", "Friends", "Other"];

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
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <h2 className="text-xl font-bold text-[var(--ink-primary)]">Saved Addresses &amp; Recipients</h2>
          <p className="text-xs text-[var(--ink-muted)]">
            Store multiple Home, Work, or Friends profiles with recipient names — just like Swiggy &amp; Zomato.
          </p>
        </div>
        {!showForm && (
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            className="rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-primary-dark)]"
          >
            + Add New Address
          </button>
        )}
      </div>

      {error && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="mt-5 space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-stone-50 p-5">
          <div className="flex flex-wrap gap-2">
            {LABEL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setLabel(preset)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  label === preset
                    ? "border-[var(--brand-primary)] bg-orange-50 text-[var(--brand-primary-dark)]"
                    : "border-[var(--border-subtle)] bg-white text-[var(--ink-muted)]"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-[var(--ink-muted)]">Recipient Name *</label>
              <input
                type="text"
                required
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="e.g. Suhreeth / Mom / Office Desk"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand-primary)]"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--ink-muted)]">Phone (optional)</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 9876543210"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-[var(--ink-muted)]">Full Address *</label>
            <input
              type="text"
              required
              minLength={5}
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
              placeholder="House/Flat no., Street, Landmark"
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand-primary)]"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="text-xs font-medium text-[var(--ink-muted)]">City *</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand-primary)]"
              >
                {SUPPORTED_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--ink-muted)]">Latitude (for ETA)</label>
              <input
                type="number"
                step="any"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                placeholder="e.g. 12.9716"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand-primary)]"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--ink-muted)]">Longitude (for ETA)</label>
              <input
                type="number"
                step="any"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                placeholder="e.g. 77.5946"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--brand-primary)]"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--ink-primary)]">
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
              className="rounded-xl bg-[var(--brand-primary)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-primary-dark)] disabled:opacity-50"
            >
              {busy ? "Saving..." : editingId ? "Update Address" : "Save Address"}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border border-[var(--border-subtle)] bg-white px-4 py-2 text-xs font-medium text-[var(--ink-muted)]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="mt-5 text-xs text-[var(--ink-muted)]">Loading saved addresses...</p>
      ) : addresses.length === 0 ? (
        <p className="mt-5 rounded-xl bg-stone-50 p-4 text-center text-xs text-[var(--ink-muted)]">
          No saved addresses yet. Add your Home, Work, or Friends delivery profile above.
        </p>
      ) : (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {addresses.map((addr) => (
            <div
              key={addr.id}
              className={`rounded-xl border p-4 text-xs ${
                addr.isDefault
                  ? "border-[var(--brand-primary)] bg-orange-50/40"
                  : "border-[var(--border-subtle)] bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-bold text-[var(--ink-primary)]">{addr.label}</span>
                  <span className="ml-2 text-[var(--ink-muted)]">· {addr.recipientName}</span>
                </div>
                {addr.isDefault && (
                  <span className="rounded-full bg-[var(--brand-primary)] px-2 py-0.5 text-[10px] font-semibold text-white">
                    Default
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[var(--ink-primary)]">{addr.addressLine}</p>
              <p className="mt-0.5 text-[var(--ink-muted)]">
                {addr.city}
                {addr.phone ? ` · ${addr.phone}` : ""}
                {addr.lat !== null && addr.lng !== null
                  ? ` · GPS (${addr.lat.toFixed(3)}, ${addr.lng.toFixed(3)})`
                  : ""}
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                {!addr.isDefault && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSetDefault(addr.id)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:bg-stone-50"
                  >
                    Set Default
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => startEdit(addr)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-[11px] font-medium text-[var(--ink-muted)] hover:bg-stone-50"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDelete(addr.id)}
                  className="rounded-lg px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
