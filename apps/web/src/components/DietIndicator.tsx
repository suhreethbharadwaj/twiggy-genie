export function DietDot({
  vegType,
  jainFriendly = false
}: {
  vegType: string;
  jainFriendly?: boolean;
}) {
  const normalized = vegType.toLowerCase();
  const isNonVeg = normalized === "nonveg" || normalized === "non-veg";
  const isEgg = normalized === "egg";
  const isJain = normalized === "jain" || jainFriendly;

  const borderClass = isNonVeg
    ? "border-red-600"
    : isEgg
      ? "border-amber-600"
      : isJain
        ? "border-teal-600"
        : "border-emerald-600";

  const dotClass = isNonVeg
    ? "bg-red-600"
    : isEgg
      ? "bg-amber-600"
      : isJain
        ? "bg-teal-600"
        : "bg-emerald-600";

  const label = isNonVeg ? "Non-veg" : isEgg ? "Egg" : isJain ? "Jain / Veg" : "Veg";

  return (
    <span
      title={label}
      aria-label={label}
      className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${borderClass} bg-white`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
    </span>
  );
}

export function SpiceMeter({ level }: { level: number }) {
  const safeLevel = Math.max(0, Math.min(5, Math.round(level)));
  if (safeLevel === 0) {
    return (
      <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-500">
        No spice
      </span>
    );
  }
  return (
    <span
      title={`Spice level ${safeLevel}/5`}
      aria-label={`Spice level ${safeLevel} out of 5`}
      className="inline-flex items-center gap-0.5"
    >
      {Array.from({ length: 5 }).map((_, idx) => (
        <span
          key={idx}
          className={`h-1.5 w-1.5 rounded-full ${
            idx < safeLevel
              ? safeLevel >= 4
                ? "bg-red-500"
                : safeLevel >= 2
                  ? "bg-orange-500"
                  : "bg-amber-400"
              : "bg-stone-200"
          }`}
        />
      ))}
    </span>
  );
}
