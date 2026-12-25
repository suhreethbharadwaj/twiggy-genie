export function CartPanelPlaceholder() {
  return (
    <aside className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
        <h2 className="text-base font-semibold text-[var(--ink-primary)]">Your Cart</h2>
        <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-600">
          0 items
        </span>
      </div>

      <div className="py-10 text-center">
        <p className="text-sm font-medium text-[var(--ink-primary)]">Cart placeholder</p>
        <p className="mt-2 text-xs leading-relaxed text-[var(--ink-muted)]">
          Live cart syncing, dietary/allergen guardrails, ETA calculation, and secure confirmation
          tokens will connect here in upcoming phases.
        </p>
      </div>

      <div className="border-t border-[var(--border-subtle)] pt-4">
        <div className="flex items-center justify-between text-sm text-[var(--ink-muted)]">
          <span>Subtotal</span>
          <span>₹0</span>
        </div>
        <button
          type="button"
          disabled
          className="mt-4 w-full cursor-not-allowed rounded-xl bg-stone-200 px-4 py-2.5 text-sm font-medium text-stone-500"
        >
          Preview Order (Phase 4+)
        </button>
      </div>
    </aside>
  );
}
