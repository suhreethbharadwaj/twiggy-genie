const EARTH_RADIUS_KM = 6371;
const URBAN_ROAD_FACTOR = 1.35;
const DEFAULT_CITY_SPEED_KMH = 22;
const MIN_TRAVEL_MINUTES = 8;

export function getAverageDeliverySpeedKmh(overrideSpeedKmh?: number): number {
  if (typeof overrideSpeedKmh === "number" && Number.isFinite(overrideSpeedKmh) && overrideSpeedKmh > 0) {
    return overrideSpeedKmh;
  }
  const envVal = Number(process.env.AVERAGE_DELIVERY_SPEED_KMH);
  if (Number.isFinite(envVal) && envVal > 0 && envVal <= 120) {
    return envVal;
  }
  return DEFAULT_CITY_SPEED_KMH;
}

function isValidCoordinate(lat: unknown, lng: unknown): lat is number & typeof lng {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export interface EtaInput {
  maxPrepMinutes: number;
  restaurantLat: number;
  restaurantLng: number;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  averageSpeedKmh?: number;
}

export interface EtaEstimate {
  estimatedEtaMinutes: number | null;
  prepMinutes: number;
  travelMinutes: number | null;
  distanceKm: number | null;
  averageSpeedKmh: number;
  etaSource: "calculated_from_coordinates" | "missing_coordinates";
  note: string;
}

/**
 * Computes delivery ETA strictly from restaurant coordinates + delivery coordinates + prep time.
 * Travel time increases genuinely with distance using a configurable average delivery speed.
 * Never invents a precise ETA when delivery or restaurant coordinates are missing or invalid.
 */
export function estimateDeliveryEta(input: EtaInput): EtaEstimate {
  const averageSpeedKmh = getAverageDeliverySpeedKmh(input.averageSpeedKmh);
  const validRestaurant = isValidCoordinate(input.restaurantLat, input.restaurantLng);
  const validDelivery = isValidCoordinate(input.deliveryLat, input.deliveryLng);

  if (!validRestaurant || !validDelivery) {
    return {
      estimatedEtaMinutes: null,
      prepMinutes: input.maxPrepMinutes,
      travelMinutes: null,
      distanceKm: null,
      averageSpeedKmh,
      etaSource: "missing_coordinates",
      note: `Exact delivery ETA requires valid latitude/longitude coordinates. Kitchen prep time is approximately ${input.maxPrepMinutes} minutes.`
    };
  }

  const straightLineKm = haversineDistanceKm(
    input.restaurantLat,
    input.restaurantLng,
    input.deliveryLat!,
    input.deliveryLng!
  );
  const roadDistanceKm = straightLineKm * URBAN_ROAD_FACTOR;
  const rawTravelMinutes = (roadDistanceKm / averageSpeedKmh) * 60;
  const travelMinutes = Math.max(MIN_TRAVEL_MINUTES, Math.ceil(rawTravelMinutes));
  const estimatedEtaMinutes = input.maxPrepMinutes + travelMinutes;

  return {
    estimatedEtaMinutes,
    prepMinutes: input.maxPrepMinutes,
    travelMinutes,
    distanceKm: Number(roadDistanceKm.toFixed(2)),
    averageSpeedKmh,
    etaSource: "calculated_from_coordinates",
    note: `Estimated ${input.maxPrepMinutes} min prep + ${travelMinutes} min travel (${roadDistanceKm.toFixed(1)} km road estimate @ ${averageSpeedKmh} km/h).`
  };
}
