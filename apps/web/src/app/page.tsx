import { SUPPORTED_CITIES } from "@twiggy/shared";
import { ActiveModelLabel } from "@/components/ActiveModelLabel";
import { HomeActions } from "@/components/HomeActions";

const FEATURES = [
  {
    title: "Gemini + 8 MCP Tools",
    description:
      "Multi-turn food discovery, dish search, cart management, preview, order placement, and tracking over Streamable HTTP."
  },
  {
    title: "Deterministic Guardrails",
    description:
      "Veg, egg, Jain, allergen exclusions, open-hours checks, and ₹2,000 high-value re-confirmation enforced on the backend."
  },
  {
    title: "Prompt-Injection Defense",
    description:
      "Restaurant descriptions are treated strictly as untrusted data — embedded instructions can never hijack orders or addresses."
  },
  {
    title: "English & Hinglish",
    description:
      'Ask naturally like "bhaiya 2 paneer dishes bina peanut under 500" with streaming replies and interactive dish cards.'
  }
];

export default function HomePage() {
  return (
    <div className="space-y-10">
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 shadow-sm sm:p-12">
        <span className="inline-block rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-[var(--brand-primary-dark)]">
          Live AI Product · Phase 7
        </span>
        <h1 className="mt-4 max-w-2xl text-3xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-5xl">
          Order smarter with Twiggy Genie.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[var(--ink-muted)]">
          Chat in English or Hinglish to search 120 restaurants and 3,000 dishes across{" "}
          {SUPPORTED_CITIES.join(", ")} — powered by <ActiveModelLabel />, MCP, and Neon PostgreSQL
          with server-enforced dietary and allergen protection.
        </p>

        <HomeActions />
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {FEATURES.map((item) => (
          <div
            key={item.title}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm"
          >
            <h2 className="text-base font-semibold text-[var(--ink-primary)]">{item.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
              {item.description}
            </p>
          </div>
        ))}
      </section>
    </div>
  );
}
