"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ApiStatusBadge } from "./ApiStatusBadge";
import { useAuth } from "./AuthProvider";

export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, loading } = useAuth();

  const linkClass = (href: string) =>
    `rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
      pathname === href
        ? "bg-orange-50 text-[var(--brand-primary-dark)]"
        : "text-[var(--ink-muted)] hover:bg-stone-100 hover:text-[var(--ink-primary)]"
    }`;

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--surface-card)]/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-sm font-bold text-white shadow-sm">
            TG
          </span>
          <span className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
            Twiggy Genie
          </span>
        </Link>

        <nav className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <Link href="/" className={linkClass("/")}>
            Home
          </Link>
          <Link href="/chat" className={linkClass("/chat")}>
            Genie Chat
          </Link>
          {user && (
            <>
              <Link href="/orders" className={linkClass("/orders")}>
                Orders
              </Link>
              <Link href="/profile" className={linkClass("/profile")}>
                Profile
              </Link>
            </>
          )}
          <div className="hidden sm:block">
            <ApiStatusBadge />
          </div>

          {!loading &&
            (user ? (
              <div className="ml-1 flex items-center gap-2 border-l border-[var(--border-subtle)] pl-3">
                <span className="hidden text-xs font-medium text-[var(--ink-muted)] md:inline">
                  {user.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    router.push("/");
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition hover:bg-stone-100"
                >
                  Log out
                </button>
              </div>
            ) : (
              <div className="ml-1 flex items-center gap-2 border-l border-[var(--border-subtle)] pl-3">
                <Link
                  href="/login"
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition hover:bg-stone-100"
                >
                  Log in
                </Link>
                <Link
                  href="/register"
                  className="rounded-lg bg-[var(--brand-primary)] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[var(--brand-primary-dark)]"
                >
                  Sign up
                </Link>
              </div>
            ))}
        </nav>
      </div>
    </header>
  );
}
