"use client";

import { useEffect, useState } from "react";
import { APP_CONFIG } from "@/lib/config";

export function ActiveModelLabel() {
  const [model, setModel] = useState<string>("Google Gemini");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${APP_CONFIG.apiBaseUrl}/api/v1`, { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { activeModel?: string } | null) => {
        if (body?.activeModel) {
          setModel(body.activeModel);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  return <span>{model}</span>;
}
