// Fare engine. Pure: no database, no clock, no network. Everything in pence.

export type LatLng = { lat: number; lng: number };

export type AirportSurcharge = {
  code: string;
  name: string;
  lat: number;
  lng: number;
  radius_m: number;
  pickup_pence: number;
  dropoff_pence: number;
};

export type PricingRules = {
  base_fare_pence: number;
  per_mile_pence: number;
  per_minute_pence: number;
  minimum_fare_pence: number;
  waiting_free_minutes: number;
  waiting_per_minute_pence: number;
  night_multiplier: number;
  night_start: string; // "22:00"
  night_end: string; // "05:00"
  airport_surcharges: AirportSurcharge[];
};

export type FareAddon = { code: string; name: string; price_pence: number; quantity?: number };

export type FareInput = {
  distanceM: number;
  durationS: number;
  pickupTime: Date;
  pickup: LatLng;
  dropoff: LatLng;
  addons?: FareAddon[];
  /** Seconds between "Arrived" and "Passenger on board". */
  waitingSeconds?: number;
  /** Extra stops added by the driver during the trip (on top of any booked add-on). */
  extraStops?: number;
  extraStopPence?: number;
};

export type FareLine = { code: string; label: string; pence: number };

export type FareBreakdown = {
  base_pence: number;
  distance_pence: number;
  time_pence: number;
  night_applied: boolean;
  night_uplift_pence: number;
  minimum_adjustment_pence: number;
  metered_pence: number;
  airport_lines: FareLine[];
  addon_lines: FareLine[];
  waiting_billable_minutes: number;
  waiting_pence: number;
  extra_stops_pence: number;
  total_pence: number;
};

const METRES_PER_MILE = 1609.344;

export function haversineM(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function minutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** Minutes past midnight in London local time (handles GMT/BST). */
export function londonMinutesOfDay(d: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

export function isNight(pickupTime: Date, start: string, end: string): boolean {
  const t = londonMinutesOfDay(pickupTime);
  const s = minutesOfDay(start);
  const e = minutesOfDay(end);
  if (s === e) return false;
  return s < e ? t >= s && t < e : t >= s || t < e;
}

export function calculateFare(input: FareInput, rules: PricingRules): FareBreakdown {
  const distanceM = Math.max(0, input.distanceM);
  const durationS = Math.max(0, input.durationS);

  const base = rules.base_fare_pence;
  const distance = Math.round((distanceM / METRES_PER_MILE) * rules.per_mile_pence);
  const time = Math.round((durationS / 60) * rules.per_minute_pence);
  const beforeNight = base + distance + time;

  const night = rules.night_multiplier > 1 && isNight(input.pickupTime, rules.night_start, rules.night_end);
  const afterNight = night ? Math.round(beforeNight * rules.night_multiplier) : beforeNight;
  const nightUplift = afterNight - beforeNight;

  const metered = Math.max(afterNight, rules.minimum_fare_pence);
  const minimumAdjustment = metered - afterNight;

  const airportLines: FareLine[] = [];
  for (const a of rules.airport_surcharges ?? []) {
    if (a.pickup_pence > 0 && haversineM(input.pickup, a) <= a.radius_m) {
      airportLines.push({ code: `${a.code}_pickup`, label: `${a.name} pickup`, pence: a.pickup_pence });
    }
    if (a.dropoff_pence > 0 && haversineM(input.dropoff, a) <= a.radius_m) {
      airportLines.push({ code: `${a.code}_dropoff`, label: `${a.name} drop-off`, pence: a.dropoff_pence });
    }
  }

  const addonLines: FareLine[] = (input.addons ?? []).map((a) => {
    const qty = Math.max(1, Math.floor(a.quantity ?? 1));
    return { code: a.code, label: qty > 1 ? `${a.name} x${qty}` : a.name, pence: a.price_pence * qty };
  });

  const waitingMinutes = Math.ceil(Math.max(0, input.waitingSeconds ?? 0) / 60);
  const billableWaiting = Math.max(0, waitingMinutes - rules.waiting_free_minutes);
  const waiting = billableWaiting * rules.waiting_per_minute_pence;

  const extraStops = Math.max(0, Math.floor(input.extraStops ?? 0)) * Math.max(0, input.extraStopPence ?? 0);

  const sum = (ls: FareLine[]) => ls.reduce((n, l) => n + l.pence, 0);
  const total = metered + sum(airportLines) + sum(addonLines) + waiting + extraStops;

  return {
    base_pence: base,
    distance_pence: distance,
    time_pence: time,
    night_applied: night,
    night_uplift_pence: nightUplift,
    minimum_adjustment_pence: minimumAdjustment,
    metered_pence: metered,
    airport_lines: airportLines,
    addon_lines: addonLines,
    waiting_billable_minutes: billableWaiting,
    waiting_pence: waiting,
    extra_stops_pence: extraStops,
    total_pence: total,
  };
}

export function formatPence(pence: number, currency = "GBP"): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: currency.toUpperCase() }).format(pence / 100);
}

/** Splits a captured fare between operator commission and driver payout. */
export function splitCommission(farePence: number, commissionPct: number): { commission_pence: number; driver_pence: number } {
  const pct = Math.min(100, Math.max(0, commissionPct));
  const commission = Math.round((farePence * pct) / 100);
  return { commission_pence: commission, driver_pence: farePence - commission };
}

export type PriceMatchResult = {
  /** beaten: we go under their price. already_cheaper: our normal fare is lower anyway. cannot_beat: their price is below our floor. */
  status: "beaten" | "already_cheaper" | "cannot_beat";
  /** What the customer pays for the ride (before add-ons). */
  ridePence: number;
  discountPence: number;
};

/**
 * Price beat. `ourRidePence` is our normal fare for the ride (no add-ons).
 * We aim `beatPct` under the other price, but never below `floorPct` of our own fare.
 */
export function priceMatch(ourRidePence: number, competitorPence: number, beatPct: number, floorPct: number): PriceMatchResult {
  if (competitorPence >= ourRidePence) return { status: "already_cheaper", ridePence: ourRidePence, discountPence: 0 };
  const target = Math.round(competitorPence * (1 - beatPct / 100));
  const floor = Math.ceil(ourRidePence * (floorPct / 100));
  if (target < floor) return { status: "cannot_beat", ridePence: ourRidePence, discountPence: 0 };
  return { status: "beaten", ridePence: target, discountPence: ourRidePence - target };
}
