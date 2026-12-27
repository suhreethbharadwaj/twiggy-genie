"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/components/AuthProvider";
import {
  ArrowRightIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SparklesIcon
} from "@/components/Icons";
import { getRememberedIdentifier } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = getRememberedIdentifier();
    if (saved) {
      setIdentifier(saved);
    }
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login(identifier, password, rememberMe);
      router.push("/chat");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card-surface mx-auto mt-6 grid max-w-4xl overflow-hidden rounded-[2rem] md:grid-cols-2">
      {/* Brand Showcase Panel */}
      <div className="relative hidden flex-col justify-between bg-gradient-to-br from-[#e85b29] via-[#cf4418] to-[#9b2c0d] p-9 text-white md:flex">
        <div>
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur-sm">
            <SparklesIcon size={22} />
          </span>
          <h2 className="mt-6 text-2xl font-extrabold leading-tight tracking-tight">
            Order safely with your AI food concierge.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-orange-100">
            Sign in with your email or verified phone number.
          </p>
        </div>

        <div className="space-y-3 text-xs font-medium text-orange-50">
          <div className="flex items-center gap-2.5">
            <ShieldCheckIcon size={16} className="shrink-0 text-amber-200" />
            <span>Diet &amp; allergen protection</span>
          </div>
          <div className="flex items-center gap-2.5">
            <LockIcon size={15} className="shrink-0 text-amber-200" />
            <span>Confirmed inside Genie Chat</span>
          </div>
        </div>
      </div>

      {/* Form */}
      <div className="p-7 sm:p-10">
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--ink-primary)]">
          Welcome back
        </h1>
        <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
          Sign in with your email or phone number.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="text-xs font-bold text-[var(--ink-secondary)]">
              Email or Phone Number
            </label>
            <input
              type="text"
              name="username"
              autoComplete="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@example.com or 9876543210"
              className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[var(--ink-secondary)]">Password</label>
            <div className="relative mt-1.5">
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 pr-10 text-sm outline-none transition focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-[var(--ink-primary)]"
              >
                {showPassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--ink-secondary)]">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 accent-[var(--brand-primary)]"
            />
            Remember my email / phone for next login
          </label>

          {error && (
            <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700">
              <ShieldAlertIcon size={14} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-brand flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold"
          >
            <span>{submitting ? "Signing in..." : "Log in"}</span>
            {!submitting && <ArrowRightIcon size={15} />}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-[var(--ink-muted)]">
          New to Twiggy Genie?{" "}
          <Link
            href="/register"
            className="font-bold text-[var(--brand-primary)] hover:underline"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
