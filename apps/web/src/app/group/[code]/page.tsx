"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/AuthProvider";
import { DietDot, SpiceMeter } from "@/components/DietIndicator";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ClockIcon,
  CopyIcon,
  LockIcon,
  MessageSquareIcon,
  MicIcon,
  PlusIcon,
  RefreshIcon,
  SendIcon,
  ShieldAlertIcon,
  SparklesIcon,
  StarIcon,
  StopIcon,
  TrashIcon,
  UsersIcon
} from "@/components/Icons";
import {
  groupOrdersApi,
  streamAgentChat,
  type DiscoveryDish,
  type GroupOrderDetail
} from "@/lib/api";
import {
  createSpeechRecognition,
  isSpeechRecognitionSupported,
  type SpeechRecognitionInstanceLike
} from "@/lib/voice";

interface GroupChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed?: string[];
  dishes?: DiscoveryDish[];
  error?: string;
}

export default function SharedGroupOrderPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = String(params.code ?? "").toUpperCase();
  const { user, loading } = useAuth();

  const [group, setGroup] = useState<GroupOrderDetail | null>(null);
  const [menu, setMenu] = useState<DiscoveryDish[]>([]);
  const [fetching, setFetching] = useState(true);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [finalizing, setFinalizing] = useState(false);
  const [locking, setLocking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"menu" | "genie">("menu");
  const [chatMessages, setChatMessages] = useState<GroupChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatConversationId, setChatConversationId] = useState<string | undefined>(undefined);
  const [chatStreaming, setChatStreaming] = useState(false);
  const [listening, setListening] = useState(false);
  const chatAbortRef = useRef<AbortController | null>(null);
  const recRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
      recRef.current?.stop();
    };
  }, []);

  const loadGroup = useCallback(async () => {
    if (!user || !code) return;
    try {
      const res = await groupOrdersApi.get(code);
      setGroup(res.groupOrder);
      setMenu(res.menu);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load group order.");
    } finally {
      setFetching(false);
    }
  }, [user, code]);

  // Initial load + auto-join open group order
  useEffect(() => {
    if (!user || !code) return;
    void (async () => {
      try {
        await groupOrdersApi.join(code).catch(() => undefined);
      } finally {
        await loadGroup();
      }
    })();
  }, [user, code, loadGroup]);

  // Poll every 6 seconds so friends' additions appear live
  useEffect(() => {
    if (!user || !group || group.status !== "OPEN") return;
    const timer = window.setInterval(() => void loadGroup(), 6000);
    return () => window.clearInterval(timer);
  }, [user, group, loadGroup]);

  async function handleCopyLink() {
    const shareUrl = `${window.location.origin}/group/${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this group order link:", shareUrl);
    }
  }

  async function handleAddDish(dishId: string) {
    setAddingId(dishId);
    setError(null);
    try {
      const res = await groupOrdersApi.addItem(code, dishId, 1);
      setGroup(res.groupOrder);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add dish.");
    } finally {
      setAddingId(null);
    }
  }

  async function handleRemoveItem(itemId: string) {
    setError(null);
    try {
      const res = await groupOrdersApi.removeItem(code, itemId);
      setGroup(res.groupOrder);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove item.");
    }
  }

  async function handleSendGroupChat(text: string) {
    const trimmed = text.trim();
    if (!trimmed || chatStreaming || !group) return;

    const userMsgId = `gu-${Date.now()}`;
    const assistantMsgId = `ga-${Date.now() + 1}`;
    setChatInput("");
    setChatStreaming(true);

    setChatMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: trimmed },
      { id: assistantMsgId, role: "assistant", content: "", toolsUsed: [], dishes: [] }
    ]);

    const controller = new AbortController();
    chatAbortRef.current = controller;

    const restaurantCtx = group.restaurant
      ? `We are inside Group Order ${group.inviteCode} for ${group.restaurant.name} (restaurant ID: ${group.restaurant.id}, city: ${group.restaurant.city}). Only recommend dishes from this restaurant when suggesting items for the group.`
      : "";
    const messageForAgent =
      chatMessages.length === 0 && restaurantCtx ? `[${restaurantCtx}]\n\n${trimmed}` : trimmed;

    try {
      await streamAgentChat(
        {
          message: messageForAgent,
          conversationId: chatConversationId,
          selectedCity: group.restaurant?.city
        },
        (event) => {
          if (event.type === "conversation" && event.conversationId) {
            setChatConversationId(event.conversationId);
          } else if (event.type === "tool-call" && event.toolName) {
            setChatMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, toolsUsed: Array.from(new Set([...(m.toolsUsed ?? []), event.toolName!])) }
                  : m
              )
            );
          } else if (event.type === "tool-result" && event.toolName) {
            const out = event.output as Record<string, unknown> | undefined;
            if (
              (event.toolName === "get_menu" || event.toolName === "search_dishes") &&
              Array.isArray(out?.dishes)
            ) {
              const all = out.dishes as DiscoveryDish[];
              const restId = group.restaurant?.id;
              const filtered = restId
                ? all.filter((d) => !d.restaurant?.id || d.restaurant.id === restId)
                : all;
              const toShow = filtered.length > 0 ? filtered : all;
              setChatMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, dishes: toShow } : m))
              );
            }
          } else if (event.type === "text-delta" && event.delta) {
            setChatMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: m.content + event.delta } : m
              )
            );
          } else if (event.type === "error" && event.message) {
            setChatMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, error: event.message } : m))
            );
          }
        },
        controller.signal
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, error: err instanceof Error ? err.message : "Could not reach Genie." }
              : m
          )
        );
      }
    } finally {
      setChatStreaming(false);
      chatAbortRef.current = null;
    }
  }

  function handleGroupVoice() {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      setError("Voice input isn't supported in this browser. Try Chrome or Edge.");
      return;
    }
    const rec = createSpeechRecognition("en-IN");
    if (!rec) return;
    let latest = "";
    rec.onresult = (event) => {
      let combined = "";
      for (let i = 0; i < event.results.length; i += 1) {
        combined += event.results[i][0].transcript;
      }
      latest = combined.trim();
      setChatInput(latest);
    };
    rec.onerror = (event) => {
      setListening(false);
      if (event.error === "network") {
        setError("Voice input couldn't reach speech service. Open in Google Chrome or Edge.");
      } else if (event.error !== "aborted" && event.error !== "no-speech") {
        setError(`Mic error: ${event.error}`);
      }
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
      if (latest && !chatStreaming) {
        void handleSendGroupChat(latest);
      }
    };
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  async function handleToggleLock() {
    if (!group) return;
    setLocking(true);
    setError(null);
    try {
      const res =
        group.status === "OPEN"
          ? await groupOrdersApi.lock(code)
          : await groupOrdersApi.unlock(code);
      setGroup(res.groupOrder);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update cart lock.");
    } finally {
      setLocking(false);
    }
  }

  async function handleFinalizeInChat() {
    setFinalizing(true);
    setError(null);
    try {
      const res = await groupOrdersApi.importToChat(code);
      const prompt = `I imported our Group Order (${res.inviteCode}) from ${res.restaurantName} into my cart. Please preview my order with full summary, total, delivery address, and ETA so I can confirm it here.`;
      router.push(`/chat?prompt=${encodeURIComponent(prompt)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finalize group order.");
    } finally {
      setFinalizing(false);
    }
  }

  if (loading || (user && fetching)) {
    return (
      <p className="py-12 text-center text-sm text-[var(--ink-muted)]">
        Loading shared group order...
      </p>
    );
  }

  if (!user) {
    return (
      <div className="card-surface mx-auto mt-10 max-w-md rounded-3xl p-8 text-center">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
          <UsersIcon size={22} />
        </span>
        <h1 className="mt-4 text-xl font-extrabold text-[var(--ink-primary)]">
          Join Group Order {code}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
          Sign in to add your dishes to this shared cart.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <Link href="/login" className="btn-brand rounded-2xl px-6 py-2.5 text-sm font-bold">
            Log in
          </Link>
          <Link
            href="/register"
            className="rounded-2xl border border-[var(--border-subtle)] bg-white px-5 py-2.5 text-sm font-semibold text-[var(--ink-primary)]"
          >
            Sign up
          </Link>
        </div>
      </div>
    );
  }

  if (!group) {
    return (
      <div className="card-surface mx-auto mt-10 max-w-md rounded-3xl p-8 text-center">
        <h1 className="text-lg font-extrabold text-[var(--ink-primary)]">
          Group order not found
        </h1>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">{error ?? "Check your invite code."}</p>
        <Link href="/group" className="btn-brand mt-5 inline-flex rounded-2xl px-5 py-2.5 text-xs font-bold">
          Back to Group Orders
        </Link>
      </div>
    );
  }

  const isHost = group.hostUserId === user.id;
  const isOpen = group.status === "OPEN";
  const isLocked = group.status === "LOCKED";
  const isFinalized = group.status === "CONFIRMED" || group.status === "CANCELLED";
  // Host retains cart edit access while OPEN or LOCKED; shared members only while OPEN.
  const canEditCart = isFinalized ? false : isHost ? true : isOpen;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="card-surface flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5 sm:p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--brand-primary-dark)]">
              <UsersIcon size={12} />
              Group Order
            </span>
            <code className="rounded-lg bg-stone-100 px-2 py-0.5 font-mono text-xs font-bold text-[var(--ink-primary)]">
              {group.inviteCode}
            </code>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                isOpen ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-stone-600"
              }`}
            >
              {group.status}
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[var(--ink-primary)]">
            {group.restaurant?.name}
          </h1>
          <p className="text-xs text-[var(--ink-muted)]">
            {group.restaurant?.cuisine} · {group.restaurant?.city} · Host: {group.hostName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--brand-primary)]/40 bg-[var(--brand-soft)] px-4 py-2 text-xs font-bold text-[var(--brand-primary-dark)] transition hover:bg-[var(--brand-primary)] hover:text-white"
          >
            {copied ? <CheckCircleIcon size={14} /> : <CopyIcon size={14} />}
            {copied ? "Link Copied!" : "Copy Share Link"}
          </button>
          <button
            type="button"
            onClick={() => void loadGroup()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2 text-xs font-bold text-[var(--ink-secondary)] hover:bg-stone-50"
          >
            <RefreshIcon size={13} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          <ShieldAlertIcon size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_370px] lg:items-start">
        {/* Left Column: Menu / Embedded Genie Chat Tabs */}
        <section className="space-y-4">
          <div className="inline-flex rounded-2xl border border-[var(--border-subtle)] bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setActiveTab("menu")}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                activeTab === "menu"
                  ? "bg-[var(--brand-primary)] text-white shadow-xs"
                  : "text-[var(--ink-secondary)] hover:bg-stone-50"
              }`}
            >
              Menu ({menu.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("genie")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                activeTab === "genie"
                  ? "bg-[var(--brand-primary)] text-white shadow-xs"
                  : "text-[var(--ink-secondary)] hover:bg-stone-50"
              }`}
            >
              <SparklesIcon size={13} />
              Ask Genie
            </button>
          </div>

          {activeTab === "menu" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {menu.map((d) => (
                <div
                  key={d.id}
                  className="card-surface flex flex-col justify-between rounded-2xl p-4 text-xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <div className="mt-1">
                          <DietDot vegType={d.vegType} jainFriendly={d.jainFriendly} />
                        </div>
                        <p className="text-[13px] font-bold text-[var(--ink-primary)]">{d.name}</p>
                      </div>
                      <span className="shrink-0 text-sm font-extrabold text-[var(--ink-primary)]">
                        ₹{d.price}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                      <SpiceMeter level={d.spiceLevel} />
                      <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                        <StarIcon size={10} /> {d.rating}
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        <ClockIcon size={11} /> {d.prepMinutes}m
                      </span>
                    </div>
                    {d.allergens.length > 0 && (
                      <p className="mt-2 inline-flex rounded-lg bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                        Allergens: {d.allergens.join(", ")}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!canEditCart || addingId === d.id}
                    onClick={() => void handleAddDish(d.id)}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--brand-primary)]/40 bg-[var(--brand-soft)] px-3 py-2 text-xs font-bold text-[var(--brand-primary-dark)] transition hover:bg-[var(--brand-primary)] hover:text-white disabled:opacity-40"
                  >
                    <PlusIcon size={13} />
                    {addingId === d.id
                      ? "Adding..."
                      : canEditCart
                        ? "Add to Group Cart"
                        : isLocked
                          ? "Locked by Host"
                          : "Finalized"}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="card-surface flex h-[540px] flex-col overflow-hidden rounded-3xl">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[#fffdf9] px-5 py-3">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-white">
                    <MessageSquareIcon size={15} />
                  </span>
                  <div>
                    <p className="text-sm font-extrabold text-[var(--ink-primary)]">
                      Genie Assistant · {group.restaurant?.name}
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      Ask for safe dishes — tap Add to drop straight into the shared cart.
                    </p>
                  </div>
                </div>
              </div>

              <div className="custom-scroll flex-1 space-y-4 overflow-y-auto px-4 py-4">
                {chatMessages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                    <SparklesIcon size={24} className="text-[var(--brand-primary)]" />
                    <p className="text-sm font-bold text-[var(--ink-primary)]">
                      Ask Genie what to add for the group!
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {[
                        "Suggest spicy dishes from this menu",
                        "Best veg options under ₹300",
                        "Show Jain friendly items here"
                      ].map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => void handleSendGroupChat(chip)}
                          className="rounded-full border border-orange-200 bg-[var(--brand-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--brand-primary-dark)] hover:bg-orange-100"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  chatMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`max-w-[90%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                          m.role === "user"
                            ? "bg-[var(--brand-primary)] font-medium text-white"
                            : "border border-[var(--border-subtle)] bg-[#fcfaf7] text-[var(--ink-primary)]"
                        }`}
                      >
                        {m.toolsUsed && m.toolsUsed.length > 0 && (
                          <div className="mb-1.5 flex flex-wrap gap-1">
                            {m.toolsUsed.map((t) => (
                              <span
                                key={t}
                                className="rounded-full bg-white px-2 py-0.5 font-mono text-[9px] font-semibold text-[var(--brand-primary-dark)]"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                        <p className="whitespace-pre-wrap">
                          {m.content || (m.error ? "" : "Thinking...")}
                        </p>
                        {m.error && <p className="mt-1 text-red-600">{m.error}</p>}
                      </div>

                      {m.dishes && m.dishes.length > 0 && (
                        <div className="mt-2 grid w-full gap-2 sm:grid-cols-2">
                          {m.dishes.slice(0, 6).map((d) => (
                            <div
                              key={d.id}
                              className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-white p-3 text-xs shadow-2xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-1.5">
                                  <div className="mt-0.5">
                                    <DietDot vegType={d.vegType} jainFriendly={d.jainFriendly} />
                                  </div>
                                  <p className="font-bold text-[var(--ink-primary)]">{d.name}</p>
                                </div>
                                <span className="shrink-0 font-extrabold">₹{d.price}</span>
                              </div>
                              <button
                                type="button"
                                disabled={!canEditCart || addingId === d.id}
                                onClick={() => void handleAddDish(d.id)}
                                className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-[var(--brand-primary)]/40 bg-[var(--brand-soft)] py-1.5 text-[11px] font-bold text-[var(--brand-primary-dark)] hover:bg-[var(--brand-primary)] hover:text-white disabled:opacity-40"
                              >
                                <PlusIcon size={12} />
                                {addingId === d.id
                                  ? "Adding..."
                                  : canEditCart
                                    ? "Add to Group Cart"
                                    : isLocked
                                      ? "Locked by Host"
                                      : "Finalized"}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
                <div ref={chatBottomRef} />
              </div>

              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  void handleSendGroupChat(chatInput);
                }}
                className="flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[#fffdf9] p-3"
              >
                <button
                  type="button"
                  onClick={handleGroupVoice}
                  disabled={chatStreaming}
                  aria-label="Voice input"
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                    listening
                      ? "border-red-400 bg-red-500 text-white animate-pulse"
                      : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--brand-soft)]"
                  }`}
                >
                  <MicIcon size={16} />
                </button>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask Genie for dishes for the group..."
                  className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-xs outline-none focus:border-[var(--brand-primary)]"
                />
                {chatStreaming ? (
                  <button
                    type="button"
                    onClick={() => chatAbortRef.current?.abort()}
                    className="inline-flex h-10 items-center justify-center rounded-xl bg-stone-900 px-3 text-white"
                  >
                    <StopIcon size={12} />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!chatInput.trim()}
                    className="btn-brand inline-flex h-10 items-center justify-center rounded-xl px-4 text-xs font-bold"
                  >
                    <SendIcon size={14} />
                  </button>
                )}
              </form>
            </div>
          )}
        </section>

        {/* Shared Cart Sidebar */}
        <aside className="card-surface lg:sticky lg:top-24 rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <h2 className="text-base font-extrabold text-[var(--ink-primary)]">
              Shared Cart
            </h2>
            <span className="rounded-full bg-[var(--brand-primary)] px-2.5 py-0.5 text-xs font-bold text-white">
              {group.itemCount}
            </span>
          </div>

          {/* Members Breakdown */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Members ({group.members.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {group.members.map((m) => (
                <span
                  key={m.id}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)]"
                >
                  <span>{m.name}</span>
                  {m.role === "HOST" && (
                    <span className="text-[9px] font-bold text-[var(--brand-primary)]">HOST</span>
                  )}
                  <span className="text-[var(--ink-muted)]">₹{m.subtotalInr}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Shared Items */}
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {group.items.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--ink-muted)]">
                No items yet — share the link so friends can add their picks!
              </p>
            ) : (
              group.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[#fffdf9] p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-[var(--ink-primary)]">
                      {item.quantity}× {item.dishName}
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      Added by <strong>{item.addedBy.name}</strong>
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="font-extrabold text-[var(--ink-primary)]">
                      ₹{item.lineTotalInr}
                    </span>
                    {canEditCart && (isHost || item.addedBy.id === user.id) && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveItem(item.id)}
                        className="text-red-600 hover:underline"
                        aria-label="Remove item"
                      >
                        <TrashIcon size={12} />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex items-center justify-between text-sm font-extrabold text-[var(--ink-primary)]">
              <span>Group Subtotal</span>
              <span>₹{group.subtotalInr}</span>
            </div>

            {isHost && !isFinalized ? (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={locking}
                  onClick={() => void handleToggleLock()}
                  className={`flex w-full items-center justify-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition disabled:opacity-50 ${
                    isLocked
                      ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                      : "border-[var(--border-subtle)] bg-white text-[var(--ink-primary)] hover:bg-stone-50"
                  }`}
                >
                  <LockIcon size={13} />
                  {locking
                    ? "Updating..."
                    : isLocked
                      ? "Unlock Cart for Friends"
                      : "Lock Cart (Host Only Access)"}
                </button>
                <button
                  type="button"
                  disabled={finalizing || group.items.length === 0}
                  onClick={() => void handleFinalizeInChat()}
                  className="btn-brand flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold"
                >
                  <span>
                    {finalizing ? "Preparing Checkout..." : "Finalize & Proceed to Payment"}
                  </span>
                  <ArrowRightIcon size={14} />
                </button>
                {isLocked && (
                  <p className="text-center text-[10px] font-medium text-amber-800">
                    Cart is locked — friends cannot edit, you still can.
                  </p>
                )}
              </div>
            ) : isHost && isFinalized ? (
              <div className="space-y-2 text-center">
                <p className="rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800">
                  Finalized — your cart is loaded in Genie Chat for payment &amp; confirmation.
                </p>
                <Link
                  href="/chat"
                  className="btn-brand inline-flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold"
                >
                  <span>Open Genie Chat Checkout</span>
                  <ArrowRightIcon size={14} />
                </Link>
              </div>
            ) : (
              <p className="flex items-center justify-center gap-1.5 rounded-xl bg-stone-50 px-3 py-2 text-center text-[11px] font-medium text-[var(--ink-muted)]">
                <LockIcon size={11} className="shrink-0" />
                {isOpen
                  ? `Waiting for ${group.hostName} to finalize.`
                  : isLocked
                    ? `Cart locked by ${group.hostName} — only host can edit now.`
                    : `Order finalized by ${group.hostName} — checkout in progress.`}
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
