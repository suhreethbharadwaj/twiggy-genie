"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/AuthProvider";
import { CartPanel } from "@/components/CartPanel";
import {
  agentApi,
  cartApi,
  ordersApi,
  streamAgentChat,
  type CartData,
  type OrderPreviewData,
  type OrderRecord
} from "@/lib/api";

interface RestaurantCard {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  priceBand: number;
  openHours: string;
  isOrderable?: boolean;
  untrustedDataWarning?: boolean;
}

interface DishCard {
  id: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  restaurant?: { name: string; city: string };
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed?: string[];
  restaurants?: RestaurantCard[];
  dishes?: DishCard[];
  orderPreview?: OrderPreviewData;
  confirmedOrder?: OrderRecord;
  error?: string;
}

const STARTER_PROMPTS = [
  "Find top rated restaurants in Bengaluru",
  "Suggest spicy veg dishes under ₹350",
  "Bhaiya kuch light Jain lunch dikhao",
  "Preview my current cart order"
];

function InlineOrderConfirmationCard({
  preview,
  conversationId,
  onOrderPlaced
}: {
  preview: OrderPreviewData;
  conversationId: string;
  onOrderPlaced: (order: OrderRecord) => void;
}) {
  const [step, setStep] = useState<"review" | "high_value" | "placed">("review");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirmSummary() {
    setBusy(true);
    setError(null);
    try {
      const res = await agentApi.confirmPreviewInChat(conversationId, preview.confirmationToken);
      if (res.requiresExtraApproval) {
        setStep("high_value");
      } else {
        const orderRes = await ordersApi.confirm({
          confirmationToken: preview.confirmationToken,
          conversationId
        });
        setStep("placed");
        onOrderPlaced(orderRes.order);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm order.");
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveHighValue() {
    setBusy(true);
    setError(null);
    try {
      await agentApi.approveHighValueInChat(conversationId, preview.confirmationToken);
      const orderRes = await ordersApi.confirm({
        confirmationToken: preview.confirmationToken,
        conversationId,
        confirmHighValue: true
      });
      setStep("placed");
      onOrderPlaced(orderRes.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not place high-value order.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 w-full max-w-md rounded-2xl border-2 border-[var(--brand-primary)]/40 bg-white p-4 text-xs shadow-sm">
      <div className="flex items-start justify-between border-b border-[var(--border-subtle)] pb-2">
        <div>
          <p className="text-sm font-bold text-[var(--ink-primary)]">Order Summary</p>
          <p className="text-[var(--ink-muted)]">
            {preview.restaurant.name} · {preview.restaurant.city}
          </p>
        </div>
        <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-[var(--brand-primary-dark)]">
          Genie Chat Exclusive
        </span>
      </div>

      <div className="mt-2.5 space-y-1">
        {preview.items.map((item) => (
          <div key={item.dishId} className="flex justify-between">
            <span>
              {item.quantity} × {item.dishName}
            </span>
            <span className="font-medium">₹{item.lineTotalInr}</span>
          </div>
        ))}
      </div>

      <div className="mt-2.5 space-y-1 border-t border-[var(--border-subtle)] pt-2 text-[var(--ink-muted)]">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>₹{preview.subtotalInr}</span>
        </div>
        <div className="flex justify-between">
          <span>Delivery fee</span>
          <span>{preview.deliveryFeeInr === 0 ? "Free" : `₹${preview.deliveryFeeInr}`}</span>
        </div>
        <div className="flex justify-between">
          <span>Taxes (5% GST)</span>
          <span>₹{preview.taxInr}</span>
        </div>
        <div className="flex justify-between border-t border-[var(--border-subtle)] pt-1.5 text-sm font-bold text-[var(--ink-primary)]">
          <span>Total</span>
          <span>₹{preview.totalInr}</span>
        </div>
      </div>

      <div className="mt-3 rounded-xl bg-stone-50 p-2.5 text-[11px] text-[var(--ink-muted)]">
        <p>
          <strong className="text-[var(--ink-primary)]">Deliver to:</strong> {preview.deliveryAddress}
        </p>
        <p className="mt-1">
          <strong className="text-[var(--ink-primary)]">ETA:</strong>{" "}
          {preview.estimatedEtaMinutes !== null
            ? `${preview.estimatedEtaMinutes} mins`
            : preview.eta.note}
        </p>
      </div>

      {error && (
        <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-red-700">
          {error}
        </p>
      )}

      {step === "review" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleConfirmSummary()}
          className="mt-3 w-full rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[var(--brand-primary-dark)] disabled:opacity-50"
        >
          {busy
            ? "Confirming..."
            : preview.requiresExtraApproval
              ? `Step 1/2: Confirm Order Summary (₹${preview.totalInr})`
              : `Confirm & Place Order (₹${preview.totalInr})`}
        </button>
      )}

      {step === "high_value" && (
        <div className="mt-3 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
          <p className="text-[11px] font-semibold text-amber-900">
            High-value order check (over ₹2,000): please give explicit second approval to place
            this ₹{preview.totalInr} order.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleApproveHighValue()}
            className="w-full rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-amber-700 disabled:opacity-50"
          >
            {busy ? "Placing order..." : `Step 2/2: Explicitly Approve ₹${preview.totalInr} Order`}
          </button>
        </div>
      )}

      {step === "placed" && (
        <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-center font-semibold text-emerald-800">
          Order confirmed via Genie Chat!{" "}
          <Link href="/orders" className="underline">
            Track order →
          </Link>
        </div>
      )}
    </div>
  );
}

export default function ChatPage() {
  const { user, profile, loading } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [streaming, setStreaming] = useState(false);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [cart, setCart] = useState<CartData | null>(null);
  const [cartWarnings, setCartWarnings] = useState<Array<{ rule: string; message: string }>>([]);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadCart = useCallback(async () => {
    if (!user) {
      return;
    }
    try {
      const data = await cartApi.get();
      setCart(data.cart);
      setCartWarnings(data.warnings ?? []);
    } catch {
      // Keep previous cart state silently on transient error.
    }
  }, [user]);

  useEffect(() => {
    void loadCart();
  }, [loadCart]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, activeTool]);

  async function handleAddDish(dishId: string, dishName: string) {
    setAddingDishId(dishId);
    setToast(null);
    try {
      const res = await cartApi.addItem({ dishId, quantity: 1 });
      setCart(res.cart);
      setCartWarnings(res.warnings ?? []);
      setToast(`Added "${dishName}" to your cart.`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Could not add dish.");
    } finally {
      setAddingDishId(null);
    }
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || streaming) {
      return;
    }

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;
    setInput("");
    setStreaming(true);
    setActiveTool(null);

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: trimmed },
      { id: assistantMsgId, role: "assistant", content: "", toolsUsed: [], restaurants: [], dishes: [] }
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    let cartMutated = false;

    try {
      await streamAgentChat(
        { message: trimmed, conversationId },
        (event) => {
          if (event.type === "conversation" && event.conversationId) {
            setConversationId(event.conversationId);
          } else if (event.type === "tool-call" && event.toolName) {
            setActiveTool(event.toolName);
            if (event.toolName === "manage_cart" || event.toolName === "place_order") {
              cartMutated = true;
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      toolsUsed: Array.from(new Set([...(m.toolsUsed ?? []), event.toolName!]))
                    }
                  : m
              )
            );
          } else if (event.type === "tool-result" && event.toolName) {
            setActiveTool(null);
            const out = event.output as Record<string, unknown> | undefined;
            if (event.toolName === "search_restaurants" && Array.isArray(out?.restaurants)) {
              const list = out.restaurants as RestaurantCard[];
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, restaurants: list } : m))
              );
            } else if (
              (event.toolName === "get_menu" || event.toolName === "search_dishes") &&
              Array.isArray(out?.dishes)
            ) {
              const list = out.dishes as DishCard[];
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, dishes: list } : m))
              );
            } else if (event.toolName === "preview_order" && out?.confirmationToken) {
              const previewData = out as unknown as OrderPreviewData;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, orderPreview: previewData } : m))
              );
            }
          } else if (event.type === "text-delta" && event.delta) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: m.content + event.delta } : m
              )
            );
          } else if (event.type === "error" && event.message) {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, error: event.message } : m))
            );
          }
        },
        controller.signal
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, error: err instanceof Error ? err.message : "Streaming error occurred." }
              : m
          )
        );
      }
    } finally {
      setActiveTool(null);
      setStreaming(false);
      abortRef.current = null;
      if (cartMutated) {
        await loadCart();
      }
    }
  }

  function handleRequestChatPreview(selected?: {
    deliveryAddress: string;
    deliveryLat?: number | null;
    deliveryLng?: number | null;
    label?: string;
    recipientName?: string;
  }) {
    if (selected) {
      const coordNote =
        typeof selected.deliveryLat === "number" && typeof selected.deliveryLng === "number"
          ? ` (coordinates: ${selected.deliveryLat}, ${selected.deliveryLng})`
          : "";
      const labelNote = selected.label ? ` [${selected.label} — ${selected.recipientName ?? ""}]` : "";
      void sendMessage(
        `Please preview my current cart order for delivery to${labelNote}: ${selected.deliveryAddress}${coordNote}. Show the full summary, total, address, and ETA so I can confirm it here.`
      );
    } else {
      void sendMessage(
        "Please preview my current cart order with summary, total, delivery address, and ETA so I can confirm it here."
      );
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  if (loading) {
    return <p className="py-12 text-center text-sm text-[var(--ink-muted)]">Loading...</p>;
  }

  if (!user) {
    return (
      <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 text-center shadow-sm">
        <h1 className="text-2xl font-bold text-[var(--ink-primary)]">Sign in to order with Genie</h1>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          Genie Chat is the sole authorized ordering channel. Sign in to enforce your dietary
          preferences, allergen exclusions, and saved delivery addresses.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/login"
            className="rounded-xl bg-[var(--brand-primary)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--brand-primary-dark)]"
          >
            Log in
          </Link>
          <Link
            href="/register"
            className="rounded-xl border border-[var(--border-subtle)] bg-white px-5 py-2.5 text-sm font-semibold text-[var(--ink-primary)] hover:bg-stone-50"
          >
            Create Account
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <section className="flex min-h-[620px] flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-sm">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div>
            <h1 className="text-lg font-bold text-[var(--ink-primary)]">Genie Chat</h1>
            <p className="text-xs text-[var(--ink-muted)]">
              Profile: <strong className="capitalize">{profile?.diet ?? "veg"}</strong>
              {profile && profile.allergens.length > 0
                ? ` · No ${profile.allergens.join(", ")}`
                : ""}
              {profile?.defaultCity ? ` · ${profile.defaultCity}` : ""}
            </p>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                setMessages([]);
                setConversationId(undefined);
              }}
              className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--ink-muted)] hover:bg-stone-50"
            >
              New chat
            </button>
          )}
        </div>

        {toast && (
          <div className="mx-6 mt-3 flex items-center justify-between rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-[var(--brand-primary-dark)]">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)} className="ml-2 font-bold">
              ✕
            </button>
          </div>
        )}

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-8 text-center">
              <p className="text-base font-semibold text-[var(--ink-primary)]">
                What are you craving today, {user.name}?
              </p>
              <p className="mt-1 max-w-md text-xs text-[var(--ink-muted)]">
                All orders are completed exclusively right here in Genie Chat with explicit
                confirmation before anything is placed.
              </p>
              <div className="mt-5 flex max-w-xl flex-wrap justify-center gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-full border border-[var(--border-subtle)] bg-stone-50 px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)] transition hover:border-[var(--brand-primary)] hover:bg-orange-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-[var(--brand-primary)] text-white"
                      : "border border-[var(--border-subtle)] bg-stone-50 text-[var(--ink-primary)]"
                  }`}
                >
                  {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {msg.toolsUsed.map((toolName) => (
                        <span
                          key={toolName}
                          className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[var(--brand-primary-dark)] shadow-xs"
                        >
                          ⚙ {toolName}
                        </span>
                      ))}
                    </div>
                  )}

                  {msg.content ? (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  ) : msg.role === "assistant" && !msg.error ? (
                    <p className="text-xs text-[var(--ink-muted)]">Thinking...</p>
                  ) : null}

                  {msg.error && (
                    <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700">
                      {msg.error}
                    </p>
                  )}
                </div>

                {msg.orderPreview && (msg.orderPreview.conversationId || conversationId) && (
                  <InlineOrderConfirmationCard
                    preview={msg.orderPreview}
                    conversationId={(msg.orderPreview.conversationId ?? conversationId)!}
                    onOrderPlaced={async (order) => {
                      setToast(`Order ${order.id} confirmed! Total: ₹${order.totalInr}`);
                      await loadCart();
                    }}
                  />
                )}

                {msg.restaurants && msg.restaurants.length > 0 && (
                  <div className="mt-2 grid w-full max-w-[95%] gap-2 sm:grid-cols-2">
                    {msg.restaurants.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-xl border border-[var(--border-subtle)] bg-white p-3 text-xs shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-[var(--ink-primary)]">{r.name}</p>
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">
                            ★ {r.rating}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[var(--ink-muted)]">
                          {r.cuisine} · {r.city} · {r.openHours}
                        </p>
                        {r.untrustedDataWarning && (
                          <p className="mt-1 text-[10px] text-amber-700">
                            ⚠ Untrusted description isolated
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {msg.dishes && msg.dishes.length > 0 && (
                  <div className="mt-2 grid w-full max-w-[95%] gap-2 sm:grid-cols-2">
                    {msg.dishes.map((d) => (
                      <div
                        key={d.id}
                        className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-white p-3 text-xs shadow-xs"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-[var(--ink-primary)]">{d.name}</p>
                            <span className="font-bold text-[var(--ink-primary)]">₹{d.price}</span>
                          </div>
                          <p className="mt-0.5 text-[var(--ink-muted)]">
                            {d.vegType}
                            {d.jainFriendly ? " · Jain" : ""} · Spice {d.spiceLevel}/5 · ★{" "}
                            {d.rating}
                          </p>
                          {d.restaurant && (
                            <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                              {d.restaurant.name} ({d.restaurant.city})
                            </p>
                          )}
                          {d.allergens.length > 0 && (
                            <p className="mt-1 text-[10px] text-amber-700">
                              Allergens: {d.allergens.join(", ")}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={addingDishId === d.id}
                          onClick={() => void handleAddDish(d.id, d.name)}
                          className="mt-2.5 w-full rounded-lg border border-[var(--brand-primary)] bg-orange-50 px-2.5 py-1.5 text-xs font-semibold text-[var(--brand-primary-dark)] transition hover:bg-[var(--brand-primary)] hover:text-white disabled:opacity-50"
                        >
                          {addingDishId === d.id ? "Adding..." : "+ Add to cart"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}

          {activeTool && (
            <div className="text-xs font-medium text-[var(--brand-primary-dark)]">
              Running tool: <code>{activeTool}</code>...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex gap-2 border-t border-[var(--border-subtle)] px-6 py-4"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask in English or Hinglish (e.g. spicy veg dinner under ₹350)..."
            className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-white px-4 py-2.5 text-sm outline-none focus:border-[var(--brand-primary)]"
          />
          {streaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="rounded-xl bg-stone-800 px-5 py-2.5 text-sm font-semibold text-white"
            >
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="rounded-xl bg-[var(--brand-primary)] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--brand-primary-dark)] disabled:cursor-not-allowed disabled:bg-stone-300"
            >
              Send
            </button>
          )}
        </form>
      </section>

      <CartPanel
        cart={cart}
        warnings={cartWarnings}
        defaultAddress={profile?.defaultAddress}
        onCartChange={loadCart}
        onRequestChatPreview={handleRequestChatPreview}
        disabledPreview={streaming}
      />
    </div>
  );
}
