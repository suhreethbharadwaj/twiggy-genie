"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSelectedAddress } from "./AddressContext";
import { ApiStatusBadge } from "./ApiStatusBadge";
import { useAuth } from "./AuthProvider";
import {
  CheckIcon,
  HomeIcon,
  LogoutIcon,
  MapPinIcon,
  MenuIcon,
  MessageSquareIcon,
  PlusIcon,
  ReceiptIcon,
  SparklesIcon,
  UserIcon,
  UsersIcon,
  XIcon
} from "./Icons";

export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, loading } = useAuth();
  const { addresses, selectedAddress, selectAddress, refreshAddresses } = useSelectedAddress();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [addrMenuOpen, setAddrMenuOpen] = useState(false);
  const addrRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (addrRef.current && !addrRef.current.contains(e.target as Node)) {
        setAddrMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const initials = user?.name
    ? user.name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join("")
    : "U";

  const linkClass = (href: string) =>
    `inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition-all ${
      pathname === href
        ? "bg-[var(--brand-soft)] text-[var(--brand-primary-dark)] ring-1 ring-orange-200/80 shadow-xs"
        : "text-[var(--ink-secondary)] hover:bg-stone-100/90 hover:text-[var(--ink-primary)]"
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)]/90 bg-white/80 backdrop-blur-xl">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="group flex shrink-0 items-center gap-2.5"
            onClick={() => setMobileOpen(false)}
          >
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#ea5d2c] to-[#c43d14] text-white shadow-[0_4px_14px_rgba(224,83,36,0.3)] transition-transform duration-150 group-hover:scale-105">
              <SparklesIcon size={18} />
            </span>
            <div className="leading-tight">
              <span className="block text-[17px] font-extrabold tracking-tight text-[var(--ink-primary)]">
                Twiggy <span className="text-[var(--brand-primary)]">Genie</span>
              </span>
              <span className="hidden text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] sm:block">
                AI Food Concierge
              </span>
            </div>
          </Link>

          {/* Swiggy/Zomato-style Top-Left Saved Address Picker */}
          {user && (
            <div ref={addrRef} className="relative min-w-0">
              <button
                type="button"
                onClick={() => {
                  void refreshAddresses();
                  setAddrMenuOpen((prev) => !prev);
                }}
                className="flex max-w-[180px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-left transition hover:border-[var(--brand-primary)]/50 hover:bg-white sm:max-w-[240px]"
              >
                <MapPinIcon size={14} className="shrink-0 text-[var(--brand-primary)]" />
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-[11px] font-extrabold text-[var(--ink-primary)]">
                    {selectedAddress ? selectedAddress.label : "Select address"}
                    {selectedAddress ? (
                      <span className="ml-1 font-medium text-[var(--ink-muted)]">
                        · {selectedAddress.city}
                      </span>
                    ) : null}
                  </p>
                  <p className="hidden truncate text-[10px] text-[var(--ink-muted)] sm:block">
                    {selectedAddress ? selectedAddress.addressLine : "Add a saved address"}
                  </p>
                </div>
                <span className="ml-0.5 text-[10px] text-[var(--ink-muted)]">▾</span>
              </button>

              {addrMenuOpen && (
                <div className="animate-fade-in-up absolute left-0 top-full z-40 mt-2 w-72 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white shadow-[0_14px_40px_rgba(26,20,18,0.14)]">
                  <div className="border-b border-[var(--border-subtle)] bg-[#fffdf9] px-4 py-2.5">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
                      Deliver To
                    </p>
                  </div>

                  <div className="max-h-64 overflow-y-auto p-2">
                    {addresses.length === 0 ? (
                      <p className="px-2 py-4 text-center text-xs text-[var(--ink-muted)]">
                        No saved addresses yet.
                      </p>
                    ) : (
                      addresses.map((addr) => {
                        const active = selectedAddress?.id === addr.id;
                        return (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() => {
                              selectAddress(addr.id);
                              setAddrMenuOpen(false);
                            }}
                            className={`flex w-full items-start justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition ${
                              active
                                ? "bg-[var(--brand-soft)] text-[var(--brand-primary-dark)]"
                                : "hover:bg-stone-50"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-[var(--ink-primary)]">
                                {addr.label}{" "}
                                <span className="font-medium text-[var(--ink-muted)]">
                                  · {addr.recipientName}
                                </span>
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-[var(--ink-muted)]">
                                {addr.addressLine}, {addr.city}
                              </p>
                            </div>
                            {active && (
                              <CheckIcon
                                size={14}
                                className="mt-0.5 shrink-0 text-[var(--brand-primary)]"
                              />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="border-t border-[var(--border-subtle)] bg-[#fffdf9] p-2">
                    <Link
                      href="/profile"
                      onClick={() => setAddrMenuOpen(false)}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-soft)] px-3 py-2 text-xs font-bold text-[var(--brand-primary-dark)] hover:bg-orange-100"
                    >
                      <PlusIcon size={13} />
                      Manage Saved Addresses
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1.5 md:flex">
          <Link href="/" className={linkClass("/")}>
            <HomeIcon size={14} />
            Home
          </Link>
          <Link href="/chat" className={linkClass("/chat")}>
            <MessageSquareIcon size={14} />
            Genie Chat
          </Link>
          {user && (
            <>
              <Link href="/group" className={linkClass("/group")}>
                <UsersIcon size={14} />
                Group
              </Link>
              <Link href="/orders" className={linkClass("/orders")}>
                <ReceiptIcon size={14} />
                Orders
              </Link>
              <Link href="/profile" className={linkClass("/profile")}>
                <UserIcon size={14} />
                Profile
              </Link>
            </>
          )}

          <div className="mx-1.5">
            <ApiStatusBadge />
          </div>

          {!loading &&
            (user ? (
              <div className="flex items-center gap-2.5 border-l border-[var(--border-subtle)] pl-3">
                <Link
                  href="/profile"
                  className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-canvas)] py-1 pl-1 pr-3 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--border-strong)]"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-amber-500 to-orange-600 text-[10px] font-bold text-white">
                    {initials}
                  </span>
                  <span className="max-w-[110px] truncate">{user.name}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    router.push("/");
                  }}
                  title="Log out"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                >
                  <LogoutIcon size={13} />
                  <span>Log out</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 border-l border-[var(--border-subtle)] pl-3">
                <Link
                  href="/login"
                  className="rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition hover:bg-stone-100 hover:text-[var(--ink-primary)]"
                >
                  Log in
                </Link>
                <Link
                  href="/register"
                  className="btn-brand rounded-xl px-4 py-1.5 text-xs font-bold"
                >
                  Sign up
                </Link>
              </div>
            ))}
        </nav>

        {/* Mobile Actions */}
        <div className="flex items-center gap-2 md:hidden">
          <ApiStatusBadge />
          <button
            type="button"
            aria-label="Toggle menu"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white text-[var(--ink-primary)]"
          >
            {mobileOpen ? <XIcon size={18} /> : <MenuIcon size={18} />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-[var(--border-subtle)] bg-white/95 px-4 py-3 backdrop-blur-lg md:hidden">
          <div className="flex flex-col gap-1">
            <Link href="/" className={linkClass("/")} onClick={() => setMobileOpen(false)}>
              <HomeIcon size={15} />
              Home
            </Link>
            <Link href="/chat" className={linkClass("/chat")} onClick={() => setMobileOpen(false)}>
              <MessageSquareIcon size={15} />
              Genie Chat
            </Link>
            {user && (
              <>
                <Link
                  href="/group"
                  className={linkClass("/group")}
                  onClick={() => setMobileOpen(false)}
                >
                  <UsersIcon size={15} />
                  Group Orders
                </Link>
                <Link
                  href="/orders"
                  className={linkClass("/orders")}
                  onClick={() => setMobileOpen(false)}
                >
                  <ReceiptIcon size={15} />
                  Orders
                </Link>
                <Link
                  href="/profile"
                  className={linkClass("/profile")}
                  onClick={() => setMobileOpen(false)}
                >
                  <UserIcon size={15} />
                  Profile &amp; Addresses
                </Link>
              </>
            )}

            <div className="mt-2 border-t border-[var(--border-subtle)] pt-3">
              {!loading &&
                (user ? (
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-amber-500 to-orange-600 text-[11px] font-bold text-white">
                        {initials}
                      </span>
                      <div>
                        <p className="text-xs font-bold text-[var(--ink-primary)]">{user.name}</p>
                        <p className="text-[11px] text-[var(--ink-muted)]">{user.email}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        logout();
                        router.push("/");
                      }}
                      className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700"
                    >
                      Log out
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      href="/login"
                      onClick={() => setMobileOpen(false)}
                      className="rounded-xl border border-[var(--border-subtle)] py-2 text-center text-xs font-semibold text-[var(--ink-primary)]"
                    >
                      Log in
                    </Link>
                    <Link
                      href="/register"
                      onClick={() => setMobileOpen(false)}
                      className="btn-brand rounded-xl py-2 text-center text-xs font-bold"
                    >
                      Sign up
                    </Link>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
