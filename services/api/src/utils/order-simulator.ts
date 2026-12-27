import { prisma } from "@twiggy/database";
import type { OrderStatus } from "@twiggy/shared";
import { ACTIVE_SIMULATED_STATUSES, NEXT_SIMULATED_STATUS } from "./order-status.js";

export interface SimulatorAdvanceResult {
  checked: number;
  advanced: number;
  skipped: boolean;
  transitions: Array<{ orderId: string; from: OrderStatus; to: OrderStatus }>;
}

const DEFAULT_INTERVAL_MS = 30_000;
const DEFAULT_STEP_AGE_MS = 25_000;

let simulatorTimer: NodeJS.Timeout | null = null;
let tickInFlight = false;

/**
 * Performs a single concurrency-safe tick of the backend order-status simulator.
 * Uses atomic compare-and-swap (`updateMany` matching both `id` and current `status`)
 * so concurrent workers or duplicate executions can never advance the same order twice.
 * Never advances CANCELLED or DELIVERED orders.
 */
export async function advanceOrdersOnce(options?: {
  stepAgeMs?: number;
  orderIds?: string[];
}): Promise<SimulatorAdvanceResult> {
  const stepAgeMs = options?.stepAgeMs ?? getSimulatorStepAgeMs();
  const cutoff = new Date(Date.now() - stepAgeMs);

  const candidates = await prisma.order.findMany({
    where: {
      status: { in: [...ACTIVE_SIMULATED_STATUSES] },
      updatedAt: { lte: cutoff },
      ...(options?.orderIds && options.orderIds.length > 0 ? { id: { in: options.orderIds } } : {})
    },
    select: { id: true, status: true },
    orderBy: { updatedAt: "asc" },
    take: 100
  });

  const transitions: Array<{ orderId: string; from: OrderStatus; to: OrderStatus }> = [];

  for (const order of candidates) {
    const nextStatus = NEXT_SIMULATED_STATUS[order.status];
    if (!nextStatus) {
      continue;
    }

    // Atomic CAS guard prevents double-advancing under concurrent workers or retries.
    const claimed = await prisma.order.updateMany({
      where: {
        id: order.id,
        status: order.status
      },
      data: {
        status: nextStatus
      }
    });

    if (claimed.count === 1) {
      transitions.push({
        orderId: order.id,
        from: order.status,
        to: nextStatus
      });
    }
  }

  return {
    checked: candidates.length,
    advanced: transitions.length,
    skipped: false,
    transitions
  };
}

export function getSimulatorIntervalMs(): number {
  const parsed = Number(process.env.ORDER_SIMULATOR_INTERVAL_MS);
  if (Number.isFinite(parsed) && parsed >= 1000) {
    return parsed;
  }
  return DEFAULT_INTERVAL_MS;
}

export function getSimulatorStepAgeMs(): number {
  const parsed = Number(process.env.ORDER_SIMULATOR_STEP_MS);
  if (Number.isFinite(parsed) && parsed >= 0) {
    return parsed;
  }
  return DEFAULT_STEP_AGE_MS;
}

export function isSimulatorEnabled(): boolean {
  const flag = process.env.ORDER_SIMULATOR_ENABLED?.trim().toLowerCase();
  if (flag === "false" || flag === "0" || flag === "off") {
    return false;
  }
  return true;
}

/**
 * Starts the singleton backend order-status simulator timer.
 * Safe against duplicate calls: if already started, it is a no-op.
 * Safe across restarts: every tick reads persisted active orders directly from PostgreSQL.
 */
export function startOrderStatusSimulator(): void {
  if (simulatorTimer !== null || !isSimulatorEnabled()) {
    return;
  }

  const intervalMs = getSimulatorIntervalMs();
  const stepAgeMs = getSimulatorStepAgeMs();

  console.log(
    `[order-simulator] Started (interval: ${intervalMs}ms, stepAge: ${stepAgeMs}ms)`
  );

  simulatorTimer = setInterval(() => {
    if (tickInFlight) {
      return;
    }
    tickInFlight = true;
    advanceOrdersOnce({ stepAgeMs })
      .then((res) => {
        if (res.advanced > 0) {
          console.log(
            `[order-simulator] Advanced ${res.advanced} order(s): ${res.transitions
              .map((t) => `${t.orderId} ${t.from}->${t.to}`)
              .join(", ")}`
          );
        }
      })
      .catch((err) => {
        console.error(
          "[order-simulator] Tick error:",
          err instanceof Error ? err.message : String(err)
        );
      })
      .finally(() => {
        tickInFlight = false;
      });
  }, intervalMs);

  // Do not hold the Node process open during shutdown.
  simulatorTimer.unref?.();
}

export function stopOrderStatusSimulator(): void {
  if (simulatorTimer !== null) {
    clearInterval(simulatorTimer);
    simulatorTimer = null;
    console.log("[order-simulator] Stopped.");
  }
}

export function isSimulatorRunning(): boolean {
  return simulatorTimer !== null;
}
