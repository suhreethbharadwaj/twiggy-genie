"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DietDot } from "@/components/DietIndicator";
import {
  ArrowRightIcon,
  LockIcon,
  MapPinIcon,
  MinusIcon,
  PlusIcon,
  ShieldAlertIcon,
  ShoppingBagIcon,
  TrashIcon,
  XIcon
} from "@/components/Icons";
import { addressesApi, cartApi, type CartData, type SavedAddressData } from "@/lib/api";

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
  onCloseMobile?: () => void;
  onSelectedCityChange?: (city: string | null) => void;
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
  disabledPreview,
  onCloseMobile,
  onSelectedCityChange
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
          onSelectedCityChange?.(def.city);
        }
      })
      .catch(() => undefined);
  }, [onSelectedCityChange]);

  const itemCount = cart?.itemCount ?? 0;
  const subtotal = cart?.subtotalInr ?? 0;
  const freeDeliveryThreshold = 500;
  const remainingForFreeDelivery = Math.max(0, freeDeliveryThreshold - subtotal);
  const deliveryProgress = Math.min(100, (subtotal / freeDeliveryThreshold) * 100);
  const selectedAddr = addresses.find((a) => a.id === selectedAddressId);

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
    if (selectedAddr) {
      onRequestChatPreview({
        deliveryAddress: `${selectedAddr.addressLine}, ${selectedAddr.city}`,
        deliveryLat: selectedAddr.lat,
        deliveryLng: selectedAddr.lng,
        label: selectedAddr.label,
        recipientName: selectedAddr.recipientName
      });
    } else if (defaultAddress) {
      onRequestChatPreview({ deliveryAddress: defaultAddress });
    } else {
      onRequestChatPreview();
    }
    onCloseMobile?.();
  }

  return (
    <aside className="card-surface flex h-full max-h-[calc(100vh-7rem)] flex-col overflow-hidden rounded-3xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-gradient-to-r from-[#fffdf9] to-[#fff5ee] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)] ring-1 ring-orange-200/70">
            <ShoppingBagIcon size={17} />
          </span>
          <div>
            <h2 className="text-sm font-extrabold text-[var(--ink-primary)]">Your Cart</h2>
            {cart?.restaurant ? (
              <p className="max-w-[190px] truncate text-[11px] font-medium text-[var(--ink-muted)]">
                {cart.restaurant.name}
              </p>
            ) : (
              <p className="text-[11px] text-[var(--ink-muted)]">Live synced cart</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-[var(--brand-primary)] px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
            {itemCount}
          </span>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close cart"
              className="rounded-lg p-1 text-[var(--ink-muted)] hover:bg-stone-100 lg:hidden"
            >
              <XIcon size={18} />
            </button>
          )}
        </div>
      </div>

      {/* Free Delivery Progress Bar */}
      {cart && cart.items.length > 0 && (
        <div className="border-b border-[var(--border-subtle)] bg-emerald-50/50 px-5 py-2.5">
          <p className="text-[11px] font-semibold text-emerald-800">
            {remainingForFreeDelivery === 0
              ? "Unlocked FREE delivery on this order!"
              : `Add ₹${remainingForFreeDelivery} more for FREE delivery`}
          </p>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-emerald-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-300"
              style={{ width: `${deliveryProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Guardrail Warnings */}
      {warnings.length > 0 && (
        <div className="mx-4 mt-3 space-y-1 rounded-2xl border border-amber-200 bg-amber-50/90 p-3 text-[11px] text-amber-900">
          {warnings.map((w, idx) => (
            <p key={idx} className="flex items-start gap-1.5">
              <ShieldAlertIcon size={13} className="mt-0.5 shrink-0 text-amber-600" />
              <span>{w.message}</span>
            </p>
          ))}
        </div>
      )}

      {/* Items List */}
      <div className="custom-scroll flex-1 overflow-y-auto px-4 py-3">
        {!cart || cart.items.length === 0 ? (
          <div className="flex h-full min-h-[200px] flex-col items-center justify-center py-8 text-center">
            <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-canvas)] text-stone-400 ring-1 ring-[var(--border-subtle)]">
              <ShoppingBagIcon size={24} />
            </span>
            <p className="mt-3 text-sm font-bold text-[var(--ink-primary)]">Your cart is empty</p>
            <p className="mt-1 max-w-[220px] text-xs leading-relaxed text-[var(--ink-muted)]">
              Ask Genie for safe dish suggestions or tap{" "}
              <strong className="text-[var(--brand-primary-dark)]">+ Add to cart</strong> on any
              dish card.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {cart.items.map((item) => (
              <div
                key={item.id}
                className="animate-fade-in-up rounded-2xl border border-[var(--border-subtle)] bg-[#fcfaf7] p-3.5 transition hover:border-[var(--border-strong)]"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2">
                    <div className="mt-1">
                      <DietDot vegType={item.vegType} jainFriendly={item.jainFriendly} />
                    </div>
                    <div>
                      <p className="text-xs font-bold leading-snug text-[var(--ink-primary)]">
                        {item.dishName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                        ₹{item.unitPriceInr} each
                        {item.jainFriendly ? " · Jain" : ""}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-extrabold text-[var(--ink-primary)]">
                    ₹{item.lineTotalInr}
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <div className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-white p-0.5 shadow-xs">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleQty(item.id, item.quantity - 1)}
                      aria-label="Decrease quantity"
                      className="inline-flex h-6 w-7 items-center justify-center rounded-lg text-[var(--ink-primary)] transition hover:bg-stone-100 disabled:opacity-40"
                    >
                      <MinusIcon size={12} />
                    </button>
                    <span className="min-w-[26px] text-center text-xs font-bold text-[var(--ink-primary)]">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleQty(item.id, item.quantity + 1)}
                      aria-label="Increase quantity"
                      className="inline-flex h-6 w-7 items-center justify-center rounded-lg text-[var(--brand-primary-dark)] transition hover:bg-orange-50 disabled:opacity-40"
                    >
                      <PlusIcon size={12} />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleQty(item.id, 0)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-40"
                  >
                    <TrashIcon size={12} />
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer Summary & Chat CTA */}
      <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[#fffdf9] p-4">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-3">
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--ink-secondary)]">
              <MapPinIcon size={12} className="text-[var(--brand-primary)]" />
              Delivery Profile
            </label>
            <Link
              href="/profile"
              className="text-[11px] font-bold text-[var(--brand-primary)] hover:underline"
            >
              Manage
            </Link>
          </div>
          {addresses.length > 0 ? (
            <select
              value={selectedAddressId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedAddressId(nextId);
                const match = addresses.find((a) => a.id === nextId);
                onSelectedCityChange?.(match?.city ?? null);
              }}
              className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-2 text-xs font-medium text-[var(--ink-primary)] outline-none focus:border-[var(--brand-primary)]"
            >
              {addresses.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} ({a.recipientName}) — {a.city}
                </option>
              ))}
            </select>
          ) : (
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {defaultAddress || "Add saved addresses in Profile for one-tap selection."}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-semibold text-[var(--ink-muted)]">Item Subtotal</span>
          <span className="text-lg font-extrabold text-[var(--ink-primary)]">₹{subtotal}</span>
        </div>

        {subtotal > 2000 && (
          <div className="flex items-start gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
            <ShieldAlertIcon size={14} className="mt-0.5 shrink-0 text-amber-600" />
            <span>Orders over ₹2,000 require extra explicit approval inside Genie Chat.</span>
          </div>
        )}

        {error && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={!cart || cart.items.length === 0 || disabledPreview}
          onClick={handleContinueInChat}
          className="btn-brand flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold sm:text-sm"
        >
          <span>Review &amp; Order in Genie Chat</span>
          <ArrowRightIcon size={15} />
        </button>

        <p className="flex items-center justify-center gap-1 text-center text-[10px] font-medium text-[var(--ink-muted)]">
          <LockIcon size={10} />
          Orders can only be placed inside Genie Chat.
        </p>
      </div>
    </aside>
  );
}
