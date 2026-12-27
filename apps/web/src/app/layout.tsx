import type { Metadata } from "next";
import { AddressProvider } from "@/components/AddressContext";
import { ActiveModelLabel } from "@/components/ActiveModelLabel";
import { AppHeader } from "@/components/AppHeader";
import { AuthProvider } from "@/components/AuthProvider";
import { SparklesIcon } from "@/components/Icons";
import "./globals.css";

export const metadata: Metadata = {
  title: "Twiggy Genie — AI Food Ordering Assistant",
  description:
    "AI-powered food ordering powered by Google Gemini, Model Context Protocol (MCP), Express Commerce API, and Neon PostgreSQL."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="flex min-h-screen flex-col">
        <AuthProvider>
          <AddressProvider>
            <AppHeader />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
              {children}
            </main>
            <footer className="mt-10 border-t border-[var(--border-subtle)] bg-white/75 backdrop-blur-md">
              <div className="mx-auto flex w-full max-w-7xl flex-col items-start justify-between gap-2 px-4 py-4 pb-20 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center sm:px-6 sm:pb-4">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                  <SparklesIcon size={13} className="text-[var(--brand-primary)]" />
                  Twiggy Genie
                </span>
                <span className="text-[11px]">
                  Powered by <ActiveModelLabel />
                </span>
              </div>
            </footer>
          </AddressProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
