import type { Metadata } from "next";
import { ActiveModelLabel } from "@/components/ActiveModelLabel";
import { AppHeader } from "@/components/AppHeader";
import { AuthProvider } from "@/components/AuthProvider";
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
      <body className="flex min-h-screen flex-col">
        <AuthProvider>
          <AppHeader />
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
          <footer className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)] py-5">
            <div className="mx-auto flex w-full max-w-7xl flex-col items-start justify-between gap-2 px-4 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center sm:px-6">
              <span>Twiggy Genie · India AI Open Round 2 (AI Engineer Build)</span>
              <span>
                <ActiveModelLabel /> · MCP Streamable HTTP · Neon PostgreSQL
              </span>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
