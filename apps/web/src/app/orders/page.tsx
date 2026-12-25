"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { ordersApi, type OrderRecord, type OrderTrackData } from "@/lib/api";

const STATUS_STEPS = ["CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

function OrdersContent() {
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("highlight");
  const { user, loading } = useAuth();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [trackingMap, setTrackingMap] = useState<Record<string, OrderTrackData>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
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
      await loadOrders();
      await handleTrack(orderId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel order.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return <p className="py-12 text-center text-sm text-[var(--ink-muted)]">Loading orders...</p>;
  }

  if (!user) {
    return (
      <div className="mx-auto mt-10 max-w-md rounded-2xl border border-[var(--border-subtle)] bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold text-[var(--ink-primary)]">Sign in to view orders</h1>
        <Link
          href="/login"
          className="mt-5 inline-block rounded-xl bg-[var(--brand-primary)] px-5 py-2.5 text-sm font-semibold text-white"
        >
          Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--ink-primary)]">Your Orders & Tracking</h1>
          <p className="text-sm text-[var(--ink-muted)]">Live order history scoped to your account.</p>
        </div>
        <button
          type="button"
          onClick={() => void loadOrders()}
          className="rounded-xl border border-[var(--border-subtle)] bg-white px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-stone-50"
        >
          Refresh
        </button>
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </p>
      )}

      {orders.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-10 text-center shadow-sm">
          <p className="text-sm font-medium text-[var(--ink-primary)]">No orders yet</p>
          <Link
            href="/chat"
            className="mt-4 inline-block rounded-xl bg-[var(--brand-primary)] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Order with Genie
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const track = trackingMap[order.id];
            const currentStatus = track?.status ?? order.status;
            const currentStepIdx = STATUS_STEPS.indexOf(currentStatus);
            const canCancel = ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING"].includes(
              currentStatus
            );

            return (
              <div
                key={order.id}
                className={`rounded-2xl border bg-white p-6 shadow-sm ${
                  highlightId === order.id
                    ? "border-[var(--brand-primary)] ring-2 ring-orange-100"
                    : "border-[var(--border-subtle)]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
                  <div>
                    <p className="text-base font-bold text-[var(--ink-primary)]">
                      {order.restaurant.name}{" "}
                      <span className="text-xs font-normal text-[var(--ink-muted)]">
                        ({order.restaurant.city})
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                      Order ID: <code>{order.id}</code> · Deliver to: {order.deliveryAddress}
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${
                        currentStatus === "CANCELLED"
                          ? "bg-red-50 text-red-700"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {currentStatus}
                    </span>
                    <p className="mt-1 text-sm font-bold text-[var(--ink-primary)]">
                      ₹{order.totalInr}
                    </p>
                  </div>
                </div>

                {currentStatus !== "CANCELLED" && (
                  <div className="mt-4 grid grid-cols-4 gap-2">
                    {STATUS_STEPS.map((step, idx) => (
                      <div key={step} className="text-center">
                        <div
                          className={`mx-auto h-2 w-full rounded-full ${
                            idx <= currentStepIdx ? "bg-[var(--brand-primary)]" : "bg-stone-200"
                          }`}
                        />
                        <p className="mt-1 text-[10px] font-medium text-[var(--ink-muted)]">
                          {step.replaceAll("_", " ")}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-4 space-y-1 text-xs text-[var(--ink-muted)]">
                  {order.items.map((item) => (
                    <div key={item.id} className="flex justify-between">
                      <span>
                        {item.quantity} × {item.dishName}
                      </span>
                      <span>₹{item.lineTotalInr}</span>
                    </div>
                  ))}
                  {order.estimatedEtaMinutes !== null && (
                    <p className="pt-2 text-[var(--ink-primary)]">
                      <strong>Estimated ETA:</strong> {order.estimatedEtaMinutes} minutes
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() => void handleTrack(order.id)}
                    className="rounded-xl border border-[var(--border-subtle)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-stone-50"
                  >
                    Refresh Tracking
                  </button>
                  {canCancel && (
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => void handleCancel(order.id)}
                      className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      Cancel Order
                    </button>
                  )}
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
    <Suspense fallback={<p className="py-12 text-center text-sm">Loading orders...</p>}>
      <OrdersContent />
    </Suspense>
  );
}
