"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Fragment,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent
} from "react";
import { useAuth } from "@/components/AuthProvider";
import { CartPanel } from "@/components/CartPanel";
import { DietDot, SpiceMeter } from "@/components/DietIndicator";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ClockIcon,
  FlameIcon,
  GlobeIcon,
  LockIcon,
  MapPinIcon,
  MicIcon,
  PlusIcon,
  ReceiptIcon,
  RefreshIcon,
  SendIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  ShoppingBagIcon,
  SparklesIcon,
  StarIcon,
  StopIcon,
  UtensilsIcon,
  VolumeIcon,
  VolumeOffIcon,
  XIcon
} from "@/components/Icons";
import {
  ApiClientError,
  agentApi,
  cartApi,
  ordersApi,
  streamAgentChat,
  type CartData,
  type OrderPreviewData,
  type OrderRecord
} from "@/lib/api";
import {
  archiveCurrentConversation,
  loadUserHistory,
  recordRecommendedDishes,
  recordRecommendedRestaurants,
  saveActiveSession,
  type ArchivedConversation
} from "@/lib/history";
import {
  createSpeechRecognition,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speakText,
  stopSpeaking,
  type SpeechRecognitionInstanceLike
} from "@/lib/voice";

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
  {
    icon: UtensilsIcon,
    tag: "Discover",
    text: "Find top rated restaurants in Bengaluru"
  },
  {
    icon: FlameIcon,
    tag: "Budget",
    text: "Suggest spicy veg dishes under ₹350"
  },
  {
    icon: GlobeIcon,
    tag: "Hinglish",
    text: "Bhaiya kuch light Jain lunch dikhao"
  },
  {
    icon: ReceiptIcon,
    tag: "Checkout",
    text: "Preview my current cart order"
  }
];

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[var(--ink-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded-md bg-stone-200/70 px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-primary)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1.5 text-[13.5px] leading-relaxed">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={idx} className="h-1" />;
        }
        const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--brand-primary)]" />
              <span>{renderInlineFormatting(bulletMatch[1])}</span>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-orange-100 text-[10px] font-bold text-[var(--brand-primary-dark)]">
                {numMatch[1]}
              </span>
              <span>{renderInlineFormatting(numMatch[2])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
}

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
    <div className="animate-fade-in-up mt-3 w-full max-w-md overflow-hidden rounded-3xl border border-[var(--brand-primary)]/40 bg-white shadow-[0_12px_36px_rgba(224,83,36,0.12)]">
      {/* Receipt Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-gradient-to-r from-[#fff6f0] via-[#fff9f3] to-white px-5 py-4">
        <div>
          <p className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[var(--ink-primary)]">
            <ReceiptIcon size={15} className="text-[var(--brand-primary)]" />
            Order Summary
          </p>
          <p className="mt-0.5 text-xs font-medium text-[var(--ink-muted)]">
            {preview.restaurant.name} · {preview.restaurant.city}
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-[10px] font-bold text-[var(--brand-primary-dark)]">
          <LockIcon size={10} />
          Chat Exclusive
        </span>
      </div>

      {/* Items & Totals */}
      <div className="px-5 py-4 text-xs">
        <div className="space-y-1.5">
          {preview.items.map((item) => (
            <div key={item.dishId} className="flex items-center justify-between gap-2">
              <span className="font-medium text-[var(--ink-primary)]">
                <span className="mr-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-md bg-stone-100 px-1 text-[10px] font-bold text-[var(--ink-secondary)]">
                  {item.quantity}×
                </span>
                {item.dishName}
              </span>
              <span className="font-bold text-[var(--ink-primary)]">₹{item.lineTotalInr}</span>
            </div>
          ))}
        </div>

        <div className="mt-3 space-y-1.5 border-t border-dashed border-[var(--border-strong)] pt-3 text-[var(--ink-muted)]">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span className="font-medium text-[var(--ink-secondary)]">₹{preview.subtotalInr}</span>
          </div>
          <div className="flex justify-between">
            <span>Delivery fee</span>
            <span
              className={
                preview.deliveryFeeInr === 0
                  ? "font-bold text-emerald-700"
                  : "font-medium text-[var(--ink-secondary)]"
              }
            >
              {preview.deliveryFeeInr === 0 ? "FREE" : `₹${preview.deliveryFeeInr}`}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Taxes (5% GST)</span>
            <span className="font-medium text-[var(--ink-secondary)]">₹{preview.taxInr}</span>
          </div>
          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 text-sm font-extrabold text-[var(--ink-primary)]">
            <span>Total Payable</span>
            <span className="text-base text-[var(--brand-primary-dark)]">₹{preview.totalInr}</span>
          </div>
        </div>

        <div className="mt-3.5 space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3 text-[11px] text-[var(--ink-secondary)]">
          <p className="flex items-start gap-1.5">
            <MapPinIcon size={13} className="mt-0.5 shrink-0 text-[var(--brand-primary)]" />
            <span>
              <strong className="text-[var(--ink-primary)]">Deliver to:</strong>{" "}
              {preview.deliveryAddress}
            </span>
          </p>
          <p className="flex items-start gap-1.5">
            <ClockIcon size={13} className="mt-0.5 shrink-0 text-emerald-600" />
            <span>
              <strong className="text-[var(--ink-primary)]">ETA:</strong>{" "}
              {preview.estimatedEtaMinutes !== null
                ? `${preview.estimatedEtaMinutes} mins`
                : preview.eta.note}
            </span>
          </p>
        </div>

        {preview.budgetExceeded && (
          <div className="mt-3 flex items-start gap-2 rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 text-[11px] font-semibold leading-snug text-amber-900">
            <ShieldAlertIcon size={15} className="mt-0.5 shrink-0 text-amber-600" />
            <span>
              Your cart total <strong>₹{preview.totalInr}</strong> exceeds your budget limit
              {preview.budgetLimitInr ? (
                <>
                  {" "}
                  of <strong>₹{preview.budgetLimitInr}</strong>
                </>
              ) : null}
              {preview.budgetOverageInr ? ` (by ₹${preview.budgetOverageInr})` : ""}. Do you still
              want to place this order?
            </span>
          </div>
        )}

        {error && (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}

        {step === "review" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleConfirmSummary()}
            className={`mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold transition disabled:opacity-50 ${
              preview.budgetExceeded
                ? "bg-amber-600 text-white shadow-sm hover:bg-amber-700"
                : "btn-brand"
            }`}
          >
            <ShieldCheckIcon size={15} />
            {busy
              ? "Confirming..."
              : preview.requiresExtraApproval
                ? `Step 1/2: Confirm Order Summary (₹${preview.totalInr})`
                : preview.budgetExceeded
                  ? `Yes, Place Order Anyway (₹${preview.totalInr})`
                  : `Confirm & Place Order (₹${preview.totalInr})`}
          </button>
        )}

        {step === "high_value" && (
          <div className="mt-4 space-y-2.5 rounded-2xl border-2 border-amber-300 bg-amber-50 p-3.5">
            <p className="flex items-start gap-2 text-[11px] font-semibold leading-snug text-amber-900">
              <ShieldAlertIcon size={16} className="mt-0.5 shrink-0 text-amber-600" />
              <span>
                High-value order protection (over ₹2,000): please give explicit second approval to
                place this <strong>₹{preview.totalInr}</strong> order.
              </span>
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleApproveHighValue()}
              className="w-full rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-50"
            >
              {busy ? "Placing order..." : `Step 2/2: Explicitly Approve ₹${preview.totalInr} Order`}
            </button>
          </div>
        )}

        {step === "placed" && (
          <div className="mt-4 flex flex-col items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm">
              <CheckCircleIcon size={20} />
            </span>
            <p className="text-xs font-extrabold text-emerald-900">
              Order confirmed via Genie Chat!
            </p>
            <Link
              href="/orders"
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-4 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-700"
            >
              Track order
              <ArrowRightIcon size={12} />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

function ChatPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, profile, loading } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [savedConversations, setSavedConversations] = useState<ArchivedConversation[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [cart, setCart] = useState<CartData | null>(null);
  const [cartWarnings, setCartWarnings] = useState<Array<{ rule: string; message: string }>>([]);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [addedDishId, setAddedDishId] = useState<string | null>(null);
  const [dishError, setDishError] = useState<{
    dishId: string;
    code: string;
    message: string;
  } | null>(null);
  const [selectedRestaurantKey, setSelectedRestaurantKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [selectedCity, setSelectedCity] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const autoPromptHandledRef = useRef<string | null>(null);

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

  // Restore saved chat history & recommendations for the signed-in user.
  useEffect(() => {
    if (!user) {
      setHistoryLoaded(false);
      return;
    }
    const stored = loadUserHistory(user.id);
    setMessages(stored.activeMessages as ChatMessage[]);
    setConversationId(stored.activeConversationId);
    setSavedConversations(stored.conversations);
    setHistoryLoaded(true);
  }, [user]);

  // Persist active chat messages & conversationId whenever they change.
  useEffect(() => {
    if (!user || !historyLoaded || streaming) {
      return;
    }
    const serializable = messages.map(({ orderPreview: _op, confirmedOrder: _co, ...rest }) => rest);
    saveActiveSession(user.id, serializable, conversationId);
  }, [user, historyLoaded, streaming, messages, conversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, activeTool]);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function handleAddDish(dishId: string, dishName: string, replaceCart = false) {
    setAddingDishId(dishId);
    setDishError(null);
    setToast(null);
    try {
      const res = await cartApi.addItem({
        dishId,
        quantity: 1,
        ...(replaceCart ? { replaceCart: true } : {})
      });
      setCart(res.cart);
      setCartWarnings(res.warnings ?? []);
      setAddedDishId(dishId);
      setToast({
        text: replaceCart
          ? `Switched restaurant & added "${dishName}" to your cart.`
          : `Added "${dishName}" to your cart.`,
        tone: "ok"
      });
      window.setTimeout(() => {
        setAddedDishId((curr) => (curr === dishId ? null : curr));
      }, 1800);
    } catch (err) {
      const code = err instanceof ApiClientError ? err.code : "ADD_FAILED";
      const message =
        err instanceof Error ? err.message : "Could not add dish to your cart.";
      setDishError({ dishId, code, message });
      setToast({
        text:
          code === "RESTAURANT_CONFLICT"
            ? `Your cart has items from another restaurant. Tap "Replace cart & add" on "${dishName}".`
            : message,
        tone: "err"
      });
    } finally {
      setAddingDishId(null);
    }
  }

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    if (profile?.defaultCity && !selectedCity) {
      setSelectedCity(profile.defaultCity);
    }
  }, [profile?.defaultCity, selectedCity]);

  const activeCity = selectedCity ?? profile?.defaultCity ?? undefined;

  const handleSelectedCityChange = useCallback((city: string | null) => {
    if (city) {
      setSelectedCity(city);
    }
  }, []);

  function toggleVoiceInput() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      setToast({
        text: "Voice input isn't supported in this browser. Try Chrome or Edge.",
        tone: "err"
      });
      return;
    }
    const rec = createSpeechRecognition("en-IN");
    if (!rec) {
      return;
    }
    stopSpeaking();
    setSpeakingMsgId(null);
    let latestTranscript = "";
    rec.onresult = (event) => {
      let combined = "";
      for (let i = 0; i < event.results.length; i += 1) {
        combined += event.results[i][0].transcript;
      }
      latestTranscript = combined.trim();
      setInput(latestTranscript);
    };
    rec.onerror = (event) => {
      setListening(false);
      if (event.error === "aborted" || event.error === "no-speech") {
        return;
      }
      if (event.error === "network") {
        setToast({
          text: "Voice input couldn't reach the browser's speech service (common in embedded browsers or Brave). Open http://localhost:3000/chat in Google Chrome or Edge to use the mic.",
          tone: "err"
        });
        return;
      }
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setToast({
          text: "Microphone permission blocked. Allow mic access in your browser settings and try again.",
          tone: "err"
        });
        return;
      }
      setToast({ text: `Mic error: ${event.error}`, tone: "err" });
    };
    rec.onend = () => {
      setListening(false);
      recognitionRef.current = null;
      if (latestTranscript.length > 0 && !streaming) {
        void sendMessage(latestTranscript);
      }
    };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  function handleSpeakMessage(msgId: string, content: string) {
    if (speakingMsgId === msgId) {
      stopSpeaking();
      setSpeakingMsgId(null);
      return;
    }
    if (!isSpeechSynthesisSupported()) {
      setToast({ text: "Speech playback isn't supported in this browser.", tone: "err" });
      return;
    }
    setSpeakingMsgId(msgId);
    speakText(content, "en-IN", () => setSpeakingMsgId(null));
  }

  let cartMutatedRefNote: string | null = null;
  void cartMutatedRefNote;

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
    let streamedAssistantText = "";

    try {
      await streamAgentChat(
        { message: trimmed, conversationId, selectedCity: activeCity },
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
            if (event.toolName === "manage_cart" || event.toolName === "place_order") {
              void loadCart();
              if (event.toolName === "manage_cart" && out?.cart) {
                setCart(out.cart as CartData);
                if (Array.isArray(out.warnings)) {
                  setCartWarnings(out.warnings as Array<{ rule: string; message: string }>);
                }
                setToast({ text: "Cart updated from Genie Chat.", tone: "ok" });
              }
            }
            if (event.toolName === "search_restaurants" && Array.isArray(out?.restaurants)) {
              const rawList = out.restaurants as RestaurantCard[];
              const list = activeCity
                ? rawList.filter((r) => r.city.toLowerCase() === activeCity.toLowerCase())
                : rawList;
              if (user && list.length > 0) {
                recordRecommendedRestaurants(user.id, list, "Genie Chat");
              }
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, restaurants: list } : m))
              );
            } else if (
              (event.toolName === "get_menu" || event.toolName === "search_dishes") &&
              Array.isArray(out?.dishes)
            ) {
              const rawList = out.dishes as DishCard[];
              const list =
                event.toolName === "search_dishes" && activeCity
                  ? rawList.filter(
                      (d) =>
                        !d.restaurant?.city ||
                        d.restaurant.city.toLowerCase() === activeCity.toLowerCase()
                    )
                  : rawList;
              if (user && list.length > 0) {
                recordRecommendedDishes(
                  user.id,
                  list,
                  event.toolName === "get_menu" ? "Restaurant Menu" : "Genie Chat"
                );
              }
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
            streamedAssistantText += event.delta;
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
      if (autoSpeak && streamedAssistantText.trim().length > 0 && !controller.signal.aborted) {
        setSpeakingMsgId(assistantMsgId);
        speakText(streamedAssistantText, "en-IN", () => setSpeakingMsgId(null));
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

  function handleSelectRestaurant(msgId: string, r: RestaurantCard) {
    if (streaming || r.isOrderable === false) {
      return;
    }
    setSelectedRestaurantKey(`${msgId}:${r.id}`);
    void sendMessage(
      `Show me the menu for ${r.name} (restaurant ID: ${r.id}) in ${r.city}.`
    );
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  // Handle deep links from Home Page or Saved History (?restaurant=R001&name=...&city=... or ?prompt=...)
  useEffect(() => {
    if (!user || !historyLoaded || streaming) {
      return;
    }
    const restaurantId = searchParams.get("restaurant");
    const restaurantName = searchParams.get("name");
    const restaurantCity = searchParams.get("city");
    const promptParam = searchParams.get("prompt");
    const key = restaurantId
      ? `r:${restaurantId}`
      : promptParam
        ? `p:${promptParam}`
        : null;
    if (!key || autoPromptHandledRef.current === key) {
      return;
    }
    autoPromptHandledRef.current = key;
    if (restaurantId) {
      void sendMessage(
        `Show me the menu for ${restaurantName ?? restaurantId} (restaurant ID: ${restaurantId})${restaurantCity ? ` in ${restaurantCity}` : ""}.`
      );
      router.replace("/chat");
    } else if (promptParam) {
      void sendMessage(promptParam);
      router.replace("/chat");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, historyLoaded, searchParams]);

  if (loading) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="flex items-center gap-2 text-sm font-medium text-[var(--ink-muted)]">
          <span className="h-2 w-2 rounded-full bg-[var(--brand-primary)] animate-typing-dot" />
          Loading Genie workspace...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="card-surface mx-auto mt-10 max-w-lg rounded-3xl p-9 text-center">
        <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ea5d2c] to-[#c43d14] text-white shadow-[0_8px_24px_rgba(224,83,36,0.28)]">
          <LockIcon size={24} />
        </span>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-[var(--ink-primary)]">
          Sign in to order with Genie
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-muted)]">
          Genie Chat is the sole authorized ordering channel. Sign in so our backend enforces your
          dietary preferences, allergen exclusions, and saved delivery profiles.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/login" className="btn-brand rounded-2xl px-6 py-3 text-sm font-bold">
            Log in
          </Link>
          <Link
            href="/register"
            className="rounded-2xl border border-[var(--border-subtle)] bg-white px-6 py-3 text-sm font-semibold text-[var(--ink-primary)] transition hover:bg-stone-50"
          >
            Create Account
          </Link>
        </div>
      </div>
    );
  }

  const cartItemCount = cart?.itemCount ?? 0;

  return (
    <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_370px] lg:items-start">
      {/* Main Chat Canvas */}
      <section className="card-surface flex h-[calc(100vh-8.5rem)] min-h-[600px] flex-col overflow-hidden rounded-3xl">
        {/* Workspace Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-gradient-to-r from-white via-[#fffdf9] to-[#fff5ee] px-5 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ea5d2c] to-[#c43d14] text-white shadow-[0_4px_14px_rgba(224,83,36,0.28)]">
              <SparklesIcon size={18} />
            </span>
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-[var(--ink-primary)]">
                Genie Chat
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold capitalize text-emerald-800">
                  <DietDot vegType={profile?.diet ?? "veg"} />
                  {profile?.diet ?? "veg"}
                </span>
                {profile && profile.allergens.length > 0 && (
                  <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 font-semibold text-red-700">
                    No {profile.allergens.join(", ")}
                  </span>
                )}
                {activeCity && (
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-orange-200 bg-[var(--brand-soft)] px-2 py-0.5 font-semibold text-[var(--brand-primary-dark)]">
                    <MapPinIcon size={10} />
                    {activeCity} only
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* Voice Output Auto-Speak Toggle */}
            <button
              type="button"
              title={autoSpeak ? "Auto-read Genie replies aloud (ON)" : "Auto-read Genie replies aloud (OFF)"}
              onClick={() => {
                setAutoSpeak((prev) => {
                  const next = !prev;
                  if (!next) {
                    stopSpeaking();
                    setSpeakingMsgId(null);
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                autoSpeak
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:bg-stone-50"
              }`}
            >
              {autoSpeak ? <VolumeIcon size={13} /> : <VolumeOffIcon size={13} />}
              <span className="hidden sm:inline">{autoSpeak ? "Voice On" : "Voice Off"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (user) {
                  setSavedConversations(loadUserHistory(user.id).conversations);
                }
                setHistoryOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition hover:bg-stone-50"
            >
              <ClockIcon size={12} />
              History
              {savedConversations.length > 0 && (
                <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink-primary)]">
                  {savedConversations.length}
                </span>
              )}
            </button>
            <Link
              href="/profile"
              className="hidden rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition hover:bg-stone-50 sm:inline-flex"
            >
              Preferences
            </Link>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  if (user) {
                    const serializable = messages.map(
                      ({ orderPreview: _op, confirmedOrder: _co, ...rest }) => rest
                    );
                    const updated = archiveCurrentConversation(user.id, serializable, conversationId);
                    setSavedConversations(updated.conversations);
                  }
                  setMessages([]);
                  setConversationId(undefined);
                  setSelectedRestaurantKey(null);
                  setDishError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition hover:bg-stone-50"
              >
                <RefreshIcon size={12} />
                New chat
              </button>
            )}
          </div>
        </div>

        {/* Inline History Panel */}
        {historyOpen && (
          <div className="border-b border-[var(--border-subtle)] bg-[#fffdf9] px-5 py-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-[var(--ink-primary)]">Saved Chat History</p>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="rounded-md p-0.5 text-[var(--ink-muted)] hover:bg-stone-100"
              >
                <XIcon size={14} />
              </button>
            </div>
            {savedConversations.length === 0 ? (
              <p className="mt-2 text-[11px] text-[var(--ink-muted)]">
                Your active conversation is auto-saved. Click &ldquo;New chat&rdquo; to archive a
                conversation here.
              </p>
            ) : (
              <div className="mt-2.5 flex max-h-40 flex-col gap-1.5 overflow-y-auto">
                {savedConversations.map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setMessages(conv.messages as ChatMessage[]);
                      setConversationId(conv.conversationId);
                      setHistoryOpen(false);
                    }}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-left transition hover:border-[var(--brand-primary)]/50 hover:bg-[var(--brand-soft)]/50"
                  >
                    <span className="truncate font-semibold text-[var(--ink-primary)]">
                      {conv.title}
                    </span>
                    <span className="shrink-0 text-[10px] text-[var(--ink-muted)]">
                      {new Date(conv.updatedAt).toLocaleDateString()}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Messages Stream */}
        <div className="custom-scroll flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-6 text-center">
              <div className="inline-flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-orange-100 via-amber-50 to-orange-200/70 text-[var(--brand-primary)] ring-1 ring-orange-200/70 shadow-sm">
                <SparklesIcon size={28} />
              </div>
              <h2 className="mt-4 text-xl font-extrabold tracking-tight text-[var(--ink-primary)] sm:text-2xl">
                What are you craving today, {user.name.split(" ")[0]}?
              </h2>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-[var(--ink-muted)] sm:text-sm">
                Chat naturally in English or Hinglish. All orders are confirmed right here with
                backend dietary, allergen, and high-value safety checks.
              </p>

              <div className="mt-6 grid w-full max-w-xl gap-2.5 sm:grid-cols-2">
                {STARTER_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.text}
                      type="button"
                      onClick={() => void sendMessage(item.text)}
                      className="group flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[#fffdf9] p-3.5 text-left transition hover:-translate-y-0.5 hover:border-[var(--brand-primary)]/50 hover:bg-[var(--brand-soft)]/60 hover:shadow-sm"
                    >
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[var(--brand-primary)] ring-1 ring-orange-200/60 transition group-hover:bg-[var(--brand-primary)] group-hover:text-white">
                        <Icon size={15} />
                      </span>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--brand-primary-dark)]">
                          {item.tag}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-[var(--ink-primary)]">
                          {item.text}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3.5 py-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
                <LockIcon size={11} className="text-[var(--brand-primary)]" />
                Orders require explicit confirmation inside this chat
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`animate-fade-in-up flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`flex max-w-[94%] items-start gap-2.5 sm:max-w-[88%] ${
                    msg.role === "user" ? "flex-row-reverse" : ""
                  }`}
                >
                  {msg.role === "assistant" && (
                    <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#ea5d2c] to-[#c43d14] text-white shadow-xs">
                      <SparklesIcon size={13} />
                    </span>
                  )}

                  <div
                    className={`rounded-3xl px-4 py-3 ${
                      msg.role === "user"
                        ? "rounded-br-md bg-gradient-to-br from-[#ea5d2c] to-[#c84117] text-[13.5px] font-medium leading-relaxed text-white shadow-[0_4px_14px_rgba(224,83,36,0.22)]"
                        : "rounded-bl-md border border-[var(--border-subtle)] bg-[#fcfaf7] text-[var(--ink-primary)] shadow-xs"
                    }`}
                  >
                    {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                      <div className="mb-2.5 flex flex-wrap gap-1.5">
                        {msg.toolsUsed.map((toolName) => (
                          <span
                            key={toolName}
                            className="inline-flex items-center gap-1 rounded-full border border-orange-200/80 bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--brand-primary-dark)] shadow-2xs"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            {toolName}
                          </span>
                        ))}
                      </div>
                    )}

                    {msg.content ? (
                      msg.role === "assistant" ? (
                        <FormattedMessage content={msg.content} />
                      ) : (
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      )
                    ) : msg.role === "assistant" && !msg.error ? (
                      <div className="flex items-center gap-1.5 py-1">
                        <span
                          className="h-2 w-2 rounded-full bg-[var(--brand-primary)] animate-typing-dot"
                          style={{ animationDelay: "0ms" }}
                        />
                        <span
                          className="h-2 w-2 rounded-full bg-[var(--brand-primary)] animate-typing-dot"
                          style={{ animationDelay: "160ms" }}
                        />
                        <span
                          className="h-2 w-2 rounded-full bg-[var(--brand-primary)] animate-typing-dot"
                          style={{ animationDelay: "320ms" }}
                        />
                        <span className="ml-1 text-xs font-medium text-[var(--ink-muted)]">
                          Thinking...
                        </span>
                      </div>
                    ) : null}

                    {msg.error && (
                      <div className="mt-2.5 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                        <ShieldAlertIcon size={14} className="mt-0.5 shrink-0" />
                        <span>{msg.error}</span>
                      </div>
                    )}

                    {msg.role === "assistant" && msg.content && !msg.error && (
                      <div className="mt-2 flex justify-end border-t border-[var(--border-subtle)]/70 pt-1.5">
                        <button
                          type="button"
                          onClick={() => handleSpeakMessage(msg.id, msg.content)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                            speakingMsgId === msg.id
                              ? "bg-[var(--brand-soft)] text-[var(--brand-primary-dark)]"
                              : "text-[var(--ink-muted)] hover:bg-stone-200/60 hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          {speakingMsgId === msg.id ? (
                            <>
                              <VolumeOffIcon size={11} />
                              Stop
                            </>
                          ) : (
                            <>
                              <VolumeIcon size={11} />
                              Listen
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Inline Order Confirmation Card */}
                {msg.orderPreview && (msg.orderPreview.conversationId || conversationId) && (
                  <div className="pl-0 sm:pl-9 w-full">
                    <InlineOrderConfirmationCard
                      preview={msg.orderPreview}
                      conversationId={(msg.orderPreview.conversationId ?? conversationId)!}
                      onOrderPlaced={async (order) => {
                        setToast({
                          text: `Order ${order.id} confirmed! Total: ₹${order.totalInr}`,
                          tone: "ok"
                        });
                        await loadCart();
                      }}
                    />
                  </div>
                )}

                {/* Restaurant Cards (Interactive — click to load menu in chat) */}
                {msg.restaurants && msg.restaurants.length > 0 && (
                  <div className="mt-3 w-full max-w-[96%] space-y-2 sm:pl-9">
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--brand-primary-dark)]">
                      <UtensilsIcon size={12} />
                      Select a restaurant to view its menu
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {msg.restaurants.map((r) => {
                        const isClosed = r.isOrderable === false;
                        const isSelected = selectedRestaurantKey === `${msg.id}:${r.id}`;
                        return (
                          <div
                            key={r.id}
                            className={`flex flex-col justify-between rounded-2xl border bg-white p-3.5 text-xs shadow-xs transition ${
                              isSelected
                                ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]/35 ring-2 ring-orange-100"
                                : isClosed
                                  ? "border-[var(--border-subtle)] bg-stone-50/70 opacity-80"
                                  : "border-[var(--border-subtle)] hover:-translate-y-0.5 hover:border-[var(--brand-primary)]/50 hover:shadow-sm"
                            }`}
                          >
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="text-[13px] font-bold text-[var(--ink-primary)]">
                                    {r.name}
                                  </p>
                                  <p className="mt-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                                    {r.cuisine} · {r.city}
                                  </p>
                                </div>
                                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white shadow-2xs">
                                  <StarIcon size={10} />
                                  {r.rating}
                                </span>
                              </div>
                              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                                <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5">
                                  <ClockIcon size={11} />
                                  {r.openHours}
                                </span>
                                <span className="rounded-full bg-stone-100 px-2 py-0.5 font-semibold text-[var(--ink-secondary)]">
                                  {"₹".repeat(Math.max(1, Math.min(4, r.priceBand)))}
                                </span>
                                {isClosed && (
                                  <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                                    Closed
                                  </span>
                                )}
                              </div>
                              {r.untrustedDataWarning && (
                                <p className="mt-2 inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">
                                  <ShieldCheckIcon size={12} />
                                  Untrusted description safely isolated
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={streaming || isClosed}
                              onClick={() => handleSelectRestaurant(msg.id, r)}
                              className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                isSelected
                                  ? "border-emerald-300 bg-emerald-600 text-white"
                                  : isClosed
                                    ? "border-stone-200 bg-stone-100 text-stone-500"
                                    : "border-[var(--brand-primary)]/40 bg-[var(--brand-soft)] text-[var(--brand-primary-dark)] hover:border-[var(--brand-primary)] hover:bg-[var(--brand-primary)] hover:text-white"
                              }`}
                            >
                              {isSelected ? (
                                <>
                                  <CheckCircleIcon size={13} />
                                  Menu Requested
                                </>
                              ) : isClosed ? (
                                "Currently Closed"
                              ) : (
                                <>
                                  <UtensilsIcon size={13} />
                                  Select &amp; View Menu
                                  <ArrowRightIcon size={12} />
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Dish Cards */}
                {msg.dishes && msg.dishes.length > 0 && (
                  <div className="mt-3 grid w-full max-w-[96%] gap-2.5 sm:grid-cols-2 sm:pl-9">
                    {msg.dishes.map((d) => {
                      const isAdding = addingDishId === d.id;
                      const isAdded = addedDishId === d.id;
                      return (
                        <div
                          key={d.id}
                          className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-white p-3.5 text-xs shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:shadow-sm"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2">
                                <div className="mt-1">
                                  <DietDot vegType={d.vegType} jainFriendly={d.jainFriendly} />
                                </div>
                                <div>
                                  <p className="text-[13px] font-bold leading-snug text-[var(--ink-primary)]">
                                    {d.name}
                                  </p>
                                  {d.restaurant && (
                                    <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                                      {d.restaurant.name} ({d.restaurant.city})
                                    </p>
                                  )}
                                </div>
                              </div>
                              <span className="shrink-0 text-sm font-extrabold text-[var(--ink-primary)]">
                                ₹{d.price}
                              </span>
                            </div>

                            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                              <SpiceMeter level={d.spiceLevel} />
                              {d.jainFriendly && (
                                <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700">
                                  Jain
                                </span>
                              )}
                              <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                                <StarIcon size={10} />
                                {d.rating}
                              </span>
                              <span className="inline-flex items-center gap-0.5">
                                <ClockIcon size={11} />
                                {d.prepMinutes}m
                              </span>
                            </div>

                            {d.allergens.length > 0 && (
                              <p className="mt-2 inline-flex flex-wrap items-center gap-1 rounded-lg border border-amber-200/90 bg-amber-50/80 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                                Allergens: {d.allergens.join(", ")}
                              </p>
                            )}
                          </div>

                          {dishError?.dishId === d.id && (
                            <div
                              className={`mt-2.5 rounded-xl border p-2.5 text-[11px] ${
                                dishError.code === "RESTAURANT_CONFLICT"
                                  ? "border-amber-300 bg-amber-50 text-amber-900"
                                  : "border-red-200 bg-red-50 text-red-800"
                              }`}
                            >
                              <p className="font-semibold leading-snug">
                                {dishError.code === "RESTAURANT_CONFLICT"
                                  ? "Cart has items from another restaurant. Switch restaurants?"
                                  : dishError.message}
                              </p>
                              {dishError.code === "RESTAURANT_CONFLICT" && (
                                <div className="mt-2 flex gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isAdding}
                                    onClick={() => void handleAddDish(d.id, d.name, true)}
                                    className="rounded-lg bg-amber-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                                  >
                                    {isAdding ? "Switching..." : "Replace cart & add"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDishError(null)}
                                    className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-[10px] font-semibold text-amber-900"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          <button
                            type="button"
                            disabled={isAdding}
                            onClick={() => void handleAddDish(d.id, d.name)}
                            className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition disabled:opacity-50 ${
                              isAdded
                                ? "border-emerald-300 bg-emerald-600 text-white"
                                : "border-[var(--brand-primary)]/40 bg-[var(--brand-soft)] text-[var(--brand-primary-dark)] hover:border-[var(--brand-primary)] hover:bg-[var(--brand-primary)] hover:text-white"
                            }`}
                          >
                            {isAdded ? (
                              <>
                                <CheckCircleIcon size={13} />
                                Added to cart
                              </>
                            ) : isAdding ? (
                              "Adding..."
                            ) : (
                              <>
                                <PlusIcon size={13} />
                                Add to cart
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))
          )}

          {activeTool && (
            <div className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50/90 px-3.5 py-1.5 text-xs font-semibold text-[var(--brand-primary-dark)] shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-[var(--brand-primary)] animate-soft-pulse" />
              Running MCP tool: <code className="font-mono font-bold">{activeTool}</code>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Docked Toast (Always visible above composer) */}
        {toast && (
          <div
            className={`animate-fade-in-up mx-4 mb-2 flex items-center justify-between rounded-2xl border px-4 py-2 text-xs font-semibold shadow-sm sm:mx-6 ${
              toast.tone === "err"
                ? "border-red-200 bg-red-50 text-red-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {toast.tone === "err" ? (
                <ShieldAlertIcon size={14} className="shrink-0" />
              ) : (
                <CheckCircleIcon size={14} className="shrink-0" />
              )}
              <span>{toast.text}</span>
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="ml-3 rounded-md p-0.5 opacity-70 hover:opacity-100"
            >
              <XIcon size={14} />
            </button>
          </div>
        )}

        {/* Composer Dock */}
        <div className="border-t border-[var(--border-subtle)] bg-[#fffdf9] px-4 py-3.5 sm:px-6">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoiceInput}
              disabled={streaming}
              title={listening ? "Listening... click to stop" : "Speak your order in English"}
              aria-label={listening ? "Stop voice input" : "Start voice input"}
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition disabled:opacity-40 ${
                listening
                  ? "border-red-400 bg-red-500 text-white shadow-md animate-pulse"
                  : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:border-[var(--brand-primary)] hover:bg-[var(--brand-soft)] hover:text-[var(--brand-primary-dark)]"
              }`}
            >
              <MicIcon size={17} />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                listening ? "Listening in English... speak now" : "Ask or tap mic to speak..."
              }
              className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-white px-4 py-3 text-sm text-[var(--ink-primary)] shadow-inner outline-none transition placeholder:text-stone-400 focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
            />
            {streaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex h-11 items-center gap-1.5 rounded-2xl bg-stone-900 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-stone-800"
              >
                <StopIcon size={12} />
                <span className="hidden sm:inline">Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="btn-brand inline-flex h-11 items-center gap-1.5 rounded-2xl px-5 text-xs font-bold sm:text-sm"
              >
                <span className="hidden sm:inline">Send</span>
                <SendIcon size={15} />
              </button>
            )}
          </form>
        </div>
      </section>

      {/* Desktop Sticky Cart Sidebar */}
      <div className="hidden lg:sticky lg:top-24 lg:block">
        <CartPanel
          cart={cart}
          warnings={cartWarnings}
          defaultAddress={profile?.defaultAddress}
          onCartChange={loadCart}
          onRequestChatPreview={handleRequestChatPreview}
          disabledPreview={streaming}
          onSelectedCityChange={handleSelectedCityChange}
        />
      </div>

      {/* Mobile Floating Cart Toggle */}
      <button
        type="button"
        onClick={() => setMobileCartOpen(true)}
        className="btn-brand fixed bottom-5 right-5 z-20 inline-flex items-center gap-2 rounded-full px-5 py-3 text-xs font-bold lg:hidden"
      >
        <ShoppingBagIcon size={16} />
        <span>Cart</span>
        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-white px-1.5 text-[10px] font-extrabold text-[var(--brand-primary-dark)]">
          {cartItemCount}
        </span>
      </button>

      {/* Mobile Cart Drawer Overlay */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-3 backdrop-blur-xs lg:hidden">
          <div className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-3xl">
            <CartPanel
              cart={cart}
              warnings={cartWarnings}
              defaultAddress={profile?.defaultAddress}
              onCartChange={loadCart}
              onRequestChatPreview={handleRequestChatPreview}
              disabledPreview={streaming}
              onCloseMobile={() => setMobileCartOpen(false)}
              onSelectedCityChange={handleSelectedCityChange}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[55vh] items-center justify-center text-sm font-medium text-[var(--ink-muted)]">
          Loading Genie workspace...
        </div>
      }
    >
      <ChatPageContent />
    </Suspense>
  );
}
