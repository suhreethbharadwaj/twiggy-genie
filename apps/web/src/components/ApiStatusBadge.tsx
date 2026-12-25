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
    checking: "bg-amber-50 text-amber-800 border-amber-200",
    online: "bg-emerald-50 text-emerald-800 border-emerald-200",
    offline: "bg-stone-100 text-stone-700 border-stone-300"
  };

  const labels: Record<Status, string> = {
    checking: "Checking API...",
    online: "API Online",
    offline: "API Offline"
  };

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${styles[status]}`}
    >
      <span
        className={`h-2 w-2 rounded-full ${
          status === "online"
            ? "bg-emerald-500"
            : status === "checking"
              ? "bg-amber-500"
              : "bg-stone-400"
        }`}
      />
      {labels[status]}
    </span>
  );
}
