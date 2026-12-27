import { HomeActions } from "@/components/HomeActions";
import { HomeDiscoveryFeed } from "@/components/HomeDiscoveryFeed";
import { SparklesIcon } from "@/components/Icons";

export default function HomePage() {
  return (
    <div className="space-y-7 pb-6">
      {/* Compact Food-First Hero Banner */}
      <section className="card-surface relative overflow-hidden rounded-[2rem] px-6 py-6 sm:px-8 sm:py-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 h-60 w-60 rounded-full bg-gradient-to-br from-orange-200/45 via-amber-100/35 to-transparent blur-3xl"
        />
        <div className="relative flex flex-col items-start justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-200/80 bg-[var(--brand-soft)] px-3 py-1 text-[11px] font-bold text-[var(--brand-primary-dark)]">
              <SparklesIcon size={12} />
              Live Restaurants &amp; Personalized Suggestions
            </span>
            <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-[var(--ink-primary)] sm:text-4xl">
              Discover &amp; order{" "}
              <span className="bg-gradient-to-r from-[#e05324] to-[#b8320e] bg-clip-text text-transparent">
                your next craving
              </span>
            </h1>
          </div>
          <div className="-mt-6 lg:mt-0">
            <HomeActions />
          </div>
        </div>
      </section>

      {/* Live Restaurants, Dish Recommendations, Search & City Filters */}
      <HomeDiscoveryFeed />
    </div>
  );
}
