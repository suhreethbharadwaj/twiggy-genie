"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  addressesApi,
  cartApi,
  type CartData,
  type SavedAddressData
} from "@/lib/api";

interface CartPanelProps {
  cart: CartData | null;
  warnings: Array<{ rule: string; message: string }>;
  defaultAddress?: string | null;
  onCartChange: () => Promise<void>;
  onRequestChatPreview: (selectedAddress?: {
    deliveryAddress: string;
    deliveryLat?: number | null;
    deliveryLng?: number | null;
    label?: string;
    recipientName?: string;
  }) => void;
  disabledPreview?: boolean;
}

/**
 * Cart Panel: Users may view & edit cart items here, but placing orders
 * MUST happen exclusively inside the active Genie Chat confirmation flow.
 */
export function CartPanel({
  cart,
  warnings,
  defaultAddress,
  onCartChange,
  onRequestChatPreview,
  disabledPreview
}: CartPanelProps) {
  const [addresses, setAddresses] = useState<SavedAddressData[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    addressesApi
      .list()
      .then((res) => {
        setAddresses(res.addresses);
        const def = res.addresses.find((a) => a.isDefault) ?? res.addresses[0];
        if (def) {
          setSelectedAddressId(def.id);
        }
      })
      .catch(() => undefined);
  }, []);

  const itemCount = cart?.itemCount ?? 0;

  async function handleQty(itemId: string, nextQty: number) {
    setBusyId(itemId);
    setError(null);
    try {
      if (nextQty <= 0) {
        await cartApi.removeItem(itemId);
      } else {
        await cartApi.updateItem(itemId, nextQty);
      }
      await onCartChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update cart.");
    } finally {
      setBusyId(null);
    }
  }

  function handleContinueInChat() {
    const selected = addresses.find((a) => a.id === selectedAddressId);
    if (selected) {
      onRequestChatPreview({
        deliveryAddress: `${selected.addressLine}, ${selected.city}`,
        deliveryLat: selected.lat,
        deliveryLng: selected.lng,
        label: selected.label,
        recipientName: selected.recipientName
      });
    } else if (defaultAddress) {
      onRequestChatPreview({ deliveryAddress: defaultAddress });
    } else {
      onRequestChatPreview();
    }
  }

  return (
    <aside className="flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--ink-primary)]">Your Cart</h2>
          {cart?.restaurant && (
            <p className="text-xs text-[var(--ink-muted)]">{cart.restaurant.name}</p>
          )}
        </div>
        <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-[var(--brand-primary-dark)]">
          {itemCount} {itemCount === 1 ? "item" : "items"}
        </span>
      </div>

      {warnings.length > 0 && (
        <div className="mt-3 space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {warnings.map((w, idx) => (
            <p key={idx}>• {w.message}</p>
          ))}
        </div>
      )}

      {!cart || cart.items.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm font-medium text-[var(--ink-primary)]">Your cart is empty</p>
          <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
            Ask Genie for recommendations or click &ldquo;+ Add&rdquo; on any dish card.
          </p>
        </div>
      ) : (
        <div className="mt-3 flex-1 space-y-3">
          {cart.items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-stone-50/70 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-[var(--ink-primary)]">{item.dishName}</p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    ₹{item.unitPriceInr} each · {item.vegType}
                    {item.jainFriendly ? " · Jain" : ""}
                  </p>
                </div>
                <span className="text-sm font-semibold text-[var(--ink-primary)]">
                  ₹{item.lineTotalInr}
                </span>
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => handleQty(item.id, item.quantity - 1)}
                  className="h-7 w-7 rounded-lg border border-[var(--border-subtle)] bg-white text-sm font-semibold hover:bg-stone-100 disabled:opacity-50"
                >
                  −
                </button>
                <span className="min-w-[20px] text-center text-sm font-medium">
                  {item.quantity}
                </span>
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => handleQty(item.id, item.quantity + 1)}
                  className="h-7 w-7 rounded-lg border border-[var(--border-subtle)] bg-white text-sm font-semibold hover:bg-stone-100 disabled:opacity-50"
                >
                  +
                </button>
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => handleQty(item.id, 0)}
                  className="ml-auto text-xs text-red-600 hover:underline disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4">
        <div>
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-[var(--ink-muted)]">Delivery Profile</label>
            <Link href="/profile" className="text-[11px] font-semibold text-[var(--brand-primary)] hover:underline">
              Manage
            </Link>
          </div>
          {addresses.length > 0 ? (
            <select
              value={selectedAddressId}
              onChange={(e) => setSelectedAddressId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 py-2 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--brand-primary)]"
            >
              {addresses.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} ({a.recipientName}) — {a.city}
                </option>
              ))}
            </select>
          ) : (
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {defaultAddress || "Add saved addresses in Profile for quick selection."}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between text-sm font-semibold text-[var(--ink-primary)]">
          <span>Subtotal</span>
          <span>₹{cart?.subtotalInr ?? 0}</span>
        </div>

        {error && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={!cart || cart.items.length === 0 || disabledPreview}
          onClick={handleContinueInChat}
          className="w-full rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--brand-primary-dark)] disabled:cursor-not-allowed disabled:bg-stone-300"
        >
          Review &amp; Order in Genie Chat →
        </button>

        <p className="text-center text-[10px] leading-snug text-[var(--ink-muted)]">
          Orders can only be confirmed inside the active Genie Chat conversation.
        </p>
      </div>
    </aside>
  );
}
