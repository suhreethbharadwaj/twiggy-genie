"use client";

import { useEffect, useState } from "react";
import { fetchApiHealth } from "@/lib/config";

type Status = "checking" | "online" | "offline";

export function ApiStatusBadge() {
  const [status, setStatus] = useState<Status>("checking");

  useEffect(() => {
    const controller = new AbortController();
    fetchApiHealth(controller.signal).then((result) => {
      setStatus(result?.status === "ok" ? "online" : "offline");
    });
    return () => controller.abort();
  }, []);

  const styles: Record<Status, string> = {
    checking: "bg-amber-50/90 text-amber-800 border-amber-200/90",
    online: "bg-emerald-50/90 text-emerald-800 border-emerald-200/90",
    offline: "bg-stone-100 text-stone-600 border-stone-300"
  };

  const labels: Record<Status, string> = {
    checking: "Connecting",
    online: "API Live",
    offline: "Offline"
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-tight ${styles[status]}`}
    >
      <span className="relative flex h-2 w-2">
        {status === "online" && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-65" />
        )}
        <span
          className={`relative inline-flex h-2 w-2 rounded-full ${
            status === "online"
              ? "bg-emerald-500"
              : status === "checking"
                ? "bg-amber-500 animate-soft-pulse"
                : "bg-stone-400"
          }`}
        />
      </span>
      {labels[status]}
    </span>
  );
}
