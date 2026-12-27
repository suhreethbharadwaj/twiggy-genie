"use client";

import Link from "next/link";
import { useAuth } from "./AuthProvider";
import { ArrowRightIcon, MapPinIcon, ReceiptIcon, SparklesIcon } from "./Icons";

export function HomeActions() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/chat"
          className="btn-brand inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-bold"
        >
          <SparklesIcon size={16} />
          Start Ordering with Genie
          <ArrowRightIcon size={16} />
        </Link>
      </div>
    );
  }

  if (user) {
    return (
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Link
          href="/chat"
          className="btn-brand inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-bold"
        >
          <SparklesIcon size={16} />
          Open Genie Chat
          <ArrowRightIcon size={16} />
        </Link>
        <Link
          href="/orders"
          className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-white px-5 py-3.5 text-sm font-semibold text-[var(--ink-primary)] shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:bg-stone-50"
        >
          <ReceiptIcon size={15} className="text-[var(--brand-primary)]" />
          My Orders
        </Link>
        <Link
          href="/profile"
          className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-white px-5 py-3.5 text-sm font-semibold text-[var(--ink-primary)] shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:bg-stone-50"
        >
          <MapPinIcon size={15} className="text-[var(--brand-primary)]" />
          Addresses &amp; Profile
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-8 flex flex-wrap items-center gap-3">
      <Link
        href="/chat"
        className="btn-brand inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-bold"
      >
        <SparklesIcon size={16} />
        Start Ordering with Genie
        <ArrowRightIcon size={16} />
      </Link>
      <Link
        href="/register"
        className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-white px-6 py-3.5 text-sm font-semibold text-[var(--ink-primary)] shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:bg-stone-50"
      >
        Create Account
      </Link>
      <Link
        href="/login"
        className="inline-flex items-center gap-1 rounded-2xl px-4 py-3.5 text-sm font-semibold text-[var(--ink-secondary)] transition hover:text-[var(--brand-primary-dark)]"
      >
        Log in
        <ArrowRightIcon size={14} />
      </Link>
    </div>
  );
}
