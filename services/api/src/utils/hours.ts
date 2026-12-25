const IST_OFFSET_MINUTES = 330; // UTC+05:30

export interface ParsedOpenHours {
  openMinutes: number;
  closeMinutes: number;
  isOvernight: boolean;
}

export function parseOpenHours(openHours: string): ParsedOpenHours | null {
  const match = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(openHours.trim());
  if (!match) {
    return null;
  }

  const openHour = Number(match[1]);
  const openMin = Number(match[2]);
  const closeHour = Number(match[3]);
  const closeMin = Number(match[4]);

  if (
    openHour > 23 ||
    openMin > 59 ||
    closeHour > 23 ||
    closeMin > 59
  ) {
    return null;
  }

  const openMinutes = openHour * 60 + openMin;
  const closeMinutes = closeHour * 60 + closeMin;

  return {
    openMinutes,
    closeMinutes,
    isOvernight: closeMinutes <= openMinutes
  };
}

export function getIstMinutesSinceMidnight(now: Date = new Date()): number {
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  return (utcMinutes + IST_OFFSET_MINUTES) % 1440;
}

/**
 * Evaluates whether a given timestamp (in IST / Asia/Kolkata) falls within
 * standard ("10:00-23:00") or overnight ("18:00-02:00") opening hours.
 */
export function isWithinOpenHours(openHours: string, now: Date = new Date()): boolean {
  const parsed = parseOpenHours(openHours);
  if (!parsed) {
    return false;
  }

  // 00:00-00:00 represents 24-hour operation.
  if (parsed.openMinutes === parsed.closeMinutes) {
    return true;
  }

  const currentMinutes = getIstMinutesSinceMidnight(now);

  if (parsed.isOvernight) {
    return currentMinutes >= parsed.openMinutes || currentMinutes < parsed.closeMinutes;
  }

  return currentMinutes >= parsed.openMinutes && currentMinutes < parsed.closeMinutes;
}

export interface RestaurantAvailabilityInput {
  isOpen: boolean;
  openHours: string;
}

export interface RestaurantAvailability {
  isOpen: boolean;
  isWithinHours: boolean;
  isOrderable: boolean;
}

export function getRestaurantAvailability(
  restaurant: RestaurantAvailabilityInput,
  now: Date = new Date()
): RestaurantAvailability {
  const isWithinHours = isWithinOpenHours(restaurant.openHours, now);
  return {
    isOpen: restaurant.isOpen,
    isWithinHours,
    isOrderable: restaurant.isOpen && isWithinHours
  };
}
