"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import {
  CheckCircleIcon,
  ClockIcon,
  LockIcon,
  MapPinIcon,
  ReceiptIcon,
  RefreshIcon,
  ShieldAlertIcon,
  SparklesIcon,
  TruckIcon,
  UtensilsIcon,
  XIcon
} from "@/components/Icons";
import { ordersApi, type OrderRecord, type OrderTrackData } from "@/lib/api";

const STATUS_STEPS = [
  { key: "PLACED", label: "Placed", icon: CheckCircleIcon },
  { key: "ACCEPTED", label: "Accepted", icon: CheckCircleIcon },
  { key: "PREPARING", label: "Preparing", icon: UtensilsIcon },
  { key: "OUT_FOR_DELIVERY", label: "On the way", icon: TruckIcon },
  { key: "DELIVERED", label: "Delivered", icon: SparklesIcon }
];

function OrdersContent() {
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("highlight");
  const { user, loading } = useAuth();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [trackingMap, setTrackingMap] = useState<Record<string, OrderTrackData>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    if (!user) {
      return;
    }
    try {
      const res = await ordersApi.list();
      setOrders(res.orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load orders.");
    }
  }, [user]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  // Poll every 6 seconds while any order is still active so simulator updates appear live.
  useEffect(() => {
    if (!user) return;
    const hasActive = orders.some((o) =>
      ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"].includes(o.status)
    );
    if (!hasActive) return;
    const timer = window.setInterval(() => void loadOrders(), 6000);
    return () => window.clearInterval(timer);
  }, [user, orders, loadOrders]);

  async function handleTrack(orderId: string) {
    setBusyId(orderId);
    setError(null);
    try {
      const track = await ordersApi.track(orderId);
      setTrackingMap((prev) => ({ ...prev, [orderId]: track }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not fetch tracking status.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(orderId: string) {
    setBusyId(orderId);
    setError(null);
    try {
      await ordersApi.cancel(orderId, "Cancelled by user from web app");
      setConfirmCancelId(null);
      await loadOrders();
      await handleTrack(orderId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel order.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[45vh] items-center justify-center">
        <p className="text-sm font-medium text-[var(--ink-muted)]">Loading orders...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="card-surface mx-auto mt-10 max-w-md rounded-3xl p-8 text-center">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
          <LockIcon size={22} />
        </span>
        <h1 className="mt-4 text-xl font-extrabold text-[var(--ink-primary)]">
          Sign in to view orders
        </h1>
        <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
          Order history and live tracking are strictly scoped to your account.
        </p>
        <Link href="/login" className="btn-brand mt-5 inline-flex rounded-2xl px-6 py-2.5 text-sm font-bold">
          Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-primary)]">
            Order History
          </p>
          <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
            Your Orders &amp; Tracking
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Track your active and past orders.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOrders()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-white px-4 py-2 text-xs font-bold text-[var(--ink-primary)] shadow-xs transition hover:bg-stone-50"
        >
          <RefreshIcon size={13} />
          Refresh All
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          <ShieldAlertIcon size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {orders.length === 0 ? (
        <div className="card-surface rounded-3xl p-12 text-center">
          <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-canvas)] text-stone-400 ring-1 ring-[var(--border-subtle)]">
            <ReceiptIcon size={24} />
          </span>
          <p className="mt-4 text-base font-bold text-[var(--ink-primary)]">No orders yet</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[var(--ink-muted)]">
            Start a conversation with Genie to discover safe dishes and place your first confirmed
            order.
          </p>
          <Link
            href="/chat"
            className="btn-brand mt-5 inline-flex items-center gap-1.5 rounded-2xl px-6 py-2.5 text-sm font-bold"
          >
            <SparklesIcon size={15} />
            Order with Genie
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const track = trackingMap[order.id];
            const currentStatus = track?.status ?? order.status;
            const currentStepIdx = STATUS_STEPS.findIndex((s) => s.key === currentStatus);
            const isCancelled = currentStatus === "CANCELLED";
            const canCancel = ["PLACED", "ACCEPTED", "PREPARING"].includes(
              currentStatus
            );

            return (
              <div
                key={order.id}
                className={`card-surface animate-fade-in-up overflow-hidden rounded-3xl transition ${
                  highlightId === order.id ? "ring-2 ring-[var(--brand-primary)]/40" : ""
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[#fffdf9] px-6 py-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-base font-extrabold text-[var(--ink-primary)]">
                        {order.restaurant.name}
                      </p>
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                        {order.restaurant.city}
                      </span>
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-muted)]">
                      <span>
                        ID: <code className="font-mono text-[11px]">{order.id}</code>
                      </span>
                      <span>·</span>
                      <span>{new Date(order.createdAt).toLocaleString()}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPinIcon size={11} className="text-[var(--brand-primary)]" />
                        {order.deliveryAddress}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-bold ${
                        isCancelled
                          ? "border-red-200 bg-red-50 text-red-700"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isCancelled ? "bg-red-500" : "bg-emerald-500"
                        }`}
                      />
                      {currentStatus.replaceAll("_", " ")}
                    </span>
                    <p className="text-lg font-extrabold text-[var(--ink-primary)]">
                      ₹{order.totalInr}
                    </p>
                  </div>
                </div>

                <div className="px-6 py-5">
                  {!isCancelled && (
                    <div className="mb-5 grid grid-cols-5 gap-1.5 sm:gap-2">
                      {STATUS_STEPS.map((step, idx) => {
                        const Icon = step.icon;
                        const active = idx <= currentStepIdx;
                        const isCurrent = idx === currentStepIdx;
                        return (
                          <div key={step.key} className="flex flex-col items-center text-center">
                            <div className="relative flex w-full items-center justify-center">
                              {idx > 0 && (
                                <div
                                  className={`absolute left-0 right-1/2 top-1/2 h-1 -translate-y-1/2 rounded-full ${
                                    idx <= currentStepIdx
                                      ? "bg-[var(--brand-primary)]"
                                      : "bg-stone-200"
                                  }`}
                                />
                              )}
                              {idx < STATUS_STEPS.length - 1 && (
                                <div
                                  className={`absolute left-1/2 right-0 top-1/2 h-1 -translate-y-1/2 rounded-full ${
                                    idx < currentStepIdx
                                      ? "bg-[var(--brand-primary)]"
                                      : "bg-stone-200"
                                  }`}
                                />
                              )}
                              <span
                                className={`relative z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border-2 transition ${
                                  active
                                    ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white shadow-sm"
                                    : "border-stone-200 bg-white text-stone-400"
                                } ${isCurrent ? "ring-4 ring-orange-100" : ""}`}
                              >
                                <Icon size={14} />
                              </span>
                            </div>
                            <p
                              className={`mt-2 text-[10px] font-bold sm:text-[11px] ${
                                active ? "text-[var(--ink-primary)]" : "text-[var(--ink-muted)]"
                              }`}
                            >
                              {step.label}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3.5 text-xs">
                    <div className="space-y-1.5">
                      {order.items.map((item) => (
                        <div key={item.id} className="flex justify-between gap-2">
                          <span className="font-medium text-[var(--ink-primary)]">
                            <span className="mr-1.5 inline-flex h-5 min-w-[22px] items-center justify-center rounded-md bg-white px-1 text-[10px] font-bold text-[var(--ink-secondary)] ring-1 ring-[var(--border-subtle)]">
                              {item.quantity}×
                            </span>
                            {item.dishName}
                          </span>
                          <span className="font-bold text-[var(--ink-primary)]">
                            ₹{item.lineTotalInr}
                          </span>
                        </div>
                      ))}
                    </div>

                    {order.estimatedEtaMinutes !== null && !isCancelled && (
                      <div className="mt-3 flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] font-semibold text-emerald-800">
                        <ClockIcon size={13} />
                        Estimated ETA: {order.estimatedEtaMinutes} minutes
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => void handleTrack(order.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-white px-4 py-2 text-xs font-bold text-[var(--ink-primary)] transition hover:bg-stone-50 disabled:opacity-50"
                    >
                      <RefreshIcon size={12} />
                      Refresh Tracking
                    </button>

                    {canCancel && confirmCancelId !== order.id && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => setConfirmCancelId(order.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                      >
                        <XIcon size={12} />
                        Cancel Order
                      </button>
                    )}

                    {canCancel && confirmCancelId === order.id && (
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs">
                        <span className="font-semibold text-red-800">Cancel this order?</span>
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void handleCancel(order.id)}
                          className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          Yes, cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(null)}
                          className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-secondary)]"
                        >
                          Keep
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense
      fallback={<p className="py-12 text-center text-sm text-[var(--ink-muted)]">Loading orders...</p>}
    >
      <OrdersContent />
    </Suspense>
  );
}
