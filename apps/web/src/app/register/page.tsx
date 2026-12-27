"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/components/AuthProvider";
import {
  ArrowRightIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MapPinIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SparklesIcon
} from "@/components/Icons";

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await register(name, email, password, phone.trim() || undefined);
      router.push("/profile");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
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
            Create your account in seconds.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-orange-100">
            Save your diet, allergies, and delivery addresses for faster ordering.
          </p>
        </div>

        <div className="space-y-3 text-xs font-medium text-orange-50">
          <div className="flex items-center gap-2.5">
            <ShieldCheckIcon size={16} className="shrink-0 text-amber-200" />
            <span>Diet &amp; allergen protection</span>
          </div>
          <div className="flex items-center gap-2.5">
            <LockIcon size={15} className="shrink-0 text-amber-200" />
            <span>Saved login email/phone for faster sign-in</span>
          </div>
          <div className="flex items-center gap-2.5">
            <MapPinIcon size={15} className="shrink-0 text-amber-200" />
            <span>Multiple delivery addresses &amp; recipients</span>
          </div>
        </div>
      </div>

      {/* Form */}
      <div className="p-7 sm:p-10">
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--ink-primary)]">
          Create account
        </h1>
        <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
          Sign up to start ordering with Twiggy Genie.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="text-xs font-bold text-[var(--ink-secondary)]">Full Name</label>
            <input
              type="text"
              name="name"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[var(--ink-secondary)]">Email</label>
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[var(--ink-secondary)]">
              Phone Number (optional)
            </label>
            <div className="mt-1.5 flex">
              <span className="inline-flex items-center rounded-l-xl border border-r-0 border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 text-sm font-semibold text-[var(--ink-secondary)]">
                +91
              </span>
              <input
                type="tel"
                name="phone"
                autoComplete="tel-national"
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9876543210"
                className="w-full rounded-r-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-orange-100"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-[var(--ink-secondary)]">
              Password (min 8 characters)
            </label>
            <div className="relative mt-1.5">
              <input
                type={showPassword ? "text" : "password"}
                name="new-password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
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
            <span>{submitting ? "Creating account..." : "Create Account"}</span>
            {!submitting && <ArrowRightIcon size={15} />}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-[var(--ink-muted)]">
          Already have an account?{" "}
          <Link href="/login" className="font-bold text-[var(--brand-primary)] hover:underline">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
