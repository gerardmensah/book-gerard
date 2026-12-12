import { describe, expect, it } from "vitest";
import { calculateFare, isNight, priceMatch, splitCommission, type PricingRules } from "@/lib/fare";

const rules: PricingRules = {
  base_fare_pence: 400,
  per_mile_pence: 200,
  per_minute_pence: 30,
  minimum_fare_pence: 900,
  waiting_free_minutes: 5,
  waiting_per_minute_pence: 50,
  night_multiplier: 1.25,
  night_start: "22:00",
  night_end: "05:00",
  airport_surcharges: [{ code: "LHR", name: "Heathrow", lat: 51.47, lng: -0.4543, radius_m: 3500, pickup_pence: 700, dropoff_pence: 600 }],
};
const MILE = 1609.344;
const day = new Date("2026-06-10T13:00:00Z"); // 14:00 London (BST)
const central = { lat: 51.5074, lng: -0.1278 };
const east = { lat: 51.5054, lng: -0.0235 };
const heathrow = { lat: 51.4723, lng: -0.4885 };
const base = { pickupTime: day, pickup: central, dropoff: east };

describe("fare engine", () => {
  it("adds base + distance + time", () => {
    const f = calculateFare({ ...base, distanceM: 5 * MILE, durationS: 20 * 60 }, rules);
    expect(f.base_pence).toBe(400);
    expect(f.distance_pence).toBe(1000);
    expect(f.time_pence).toBe(600);
    expect(f.total_pence).toBe(2000);
    expect(f.night_applied).toBe(false);
  });

  it("applies the minimum fare to short trips", () => {
    const f = calculateFare({ ...base, distanceM: 0.5 * MILE, durationS: 3 * 60 }, rules);
    expect(f.metered_pence).toBe(900);
    expect(f.minimum_adjustment_pence).toBe(900 - (400 + 100 + 90));
    expect(f.total_pence).toBe(900);
  });

  it("applies the night multiplier to the metered fare only", () => {
    const night = new Date("2026-06-10T22:30:00Z"); // 23:30 London
    const f = calculateFare({ ...base, pickupTime: night, distanceM: 5 * MILE, durationS: 20 * 60, addons: [{ code: "child_seat", name: "Child seat", price_pence: 500 }] }, rules);
    expect(f.night_applied).toBe(true);
    expect(f.night_uplift_pence).toBe(500);
    expect(f.total_pence).toBe(2500 + 500);
  });

  it("works out night in London time, across midnight and in BST", () => {
    expect(isNight(new Date("2026-06-10T20:30:00Z"), "22:00", "05:00")).toBe(false); // 21:30 BST
    expect(isNight(new Date("2026-06-10T21:00:00Z"), "22:00", "05:00")).toBe(true); // 22:00 BST
    expect(isNight(new Date("2026-01-10T04:59:00Z"), "22:00", "05:00")).toBe(true); // 04:59 GMT
    expect(isNight(new Date("2026-01-10T05:00:00Z"), "22:00", "05:00")).toBe(false);
    expect(isNight(new Date("2026-01-10T03:00:00Z"), "01:00", "04:00")).toBe(true);
    expect(isNight(day, "00:00", "00:00")).toBe(false);
  });

  it("adds airport surcharges for pickup and drop-off inside the zone", () => {
    const out = calculateFare({ pickupTime: day, pickup: central, dropoff: heathrow, distanceM: 16 * MILE, durationS: 50 * 60 }, rules);
    expect(out.airport_lines).toEqual([{ code: "LHR_dropoff", label: "Heathrow drop-off", pence: 600 }]);
    const back = calculateFare({ pickupTime: day, pickup: heathrow, dropoff: central, distanceM: 16 * MILE, durationS: 50 * 60 }, rules);
    expect(back.airport_lines[0].pence).toBe(700);
    expect(back.total_pence - out.total_pence).toBe(100);
  });

  it("adds add-ons with quantity", () => {
    const f = calculateFare({ ...base, distanceM: 5 * MILE, durationS: 1200, addons: [{ code: "extra_stop", name: "Extra stop", price_pence: 800, quantity: 2 }] }, rules);
    expect(f.addon_lines[0]).toEqual({ code: "extra_stop", label: "Extra stop x2", pence: 1600 });
    expect(f.total_pence).toBe(3600);
  });

  it("charges waiting only after the free minutes, rounding part minutes up", () => {
    const calc = (s: number) => calculateFare({ ...base, distanceM: 5 * MILE, durationS: 1200, waitingSeconds: s }, rules);
    expect(calc(0).waiting_pence).toBe(0);
    expect(calc(5 * 60).waiting_pence).toBe(0);
    expect(calc(5 * 60 + 1).waiting_pence).toBe(50);
    expect(calc(12 * 60).waiting_pence).toBe(350);
    expect(calc(12 * 60).total_pence).toBe(2350);
  });

  it("adds driver-recorded extra stops", () => {
    const f = calculateFare({ ...base, distanceM: 5 * MILE, durationS: 1200, extraStops: 2, extraStopPence: 800 }, rules);
    expect(f.extra_stops_pence).toBe(1600);
  });

  it("never returns negative or fractional pence for odd input", () => {
    const f = calculateFare({ ...base, distanceM: -50, durationS: 123.4, waitingSeconds: -9, extraStops: -1, extraStopPence: 800 }, rules);
    expect(Number.isInteger(f.total_pence)).toBe(true);
    expect(f.total_pence).toBe(900);
  });

  it("is pure: same input, same output, input untouched", () => {
    const input = { ...base, distanceM: 4321, durationS: 987, addons: [{ code: "a", name: "A", price_pence: 100 }] };
    const copy = JSON.parse(JSON.stringify(input));
    expect(calculateFare(input, rules)).toEqual(calculateFare(input, rules));
    expect(JSON.parse(JSON.stringify(input))).toEqual(copy);
  });

  it("splits commission without losing a penny", () => {
    expect(splitCommission(3333, 15)).toEqual({ commission_pence: 500, driver_pence: 2833 });
    expect(splitCommission(1000, 0)).toEqual({ commission_pence: 0, driver_pence: 1000 });
    expect(splitCommission(1000, 250)).toEqual({ commission_pence: 1000, driver_pence: 0 });
  });
});

describe("price beat", () => {
  it("goes 10% under their price when that is above our floor", () => {
    expect(priceMatch(3000, 2800, 10, 75)).toEqual({ status: "beaten", ridePence: 2520, discountPence: 480 });
  });
  it("does nothing when we are already cheaper or level", () => {
    expect(priceMatch(2000, 2500, 10, 75)).toEqual({ status: "already_cheaper", ridePence: 2000, discountPence: 0 });
    expect(priceMatch(2000, 2000, 10, 75).status).toBe("already_cheaper");
  });
  it("never goes below the floor, however low the shown price", () => {
    expect(priceMatch(3000, 1000, 10, 75)).toEqual({ status: "cannot_beat", ridePence: 3000, discountPence: 0 });
    // 2500 less 10% = 2250 = exactly the 75% floor of 3000: allowed
    expect(priceMatch(3000, 2500, 10, 75).status).toBe("beaten");
    expect(priceMatch(3000, 2499, 10, 75).status).toBe("cannot_beat");
  });
});

import { pricesIn } from "@/lib/ocr";
describe("prices read from a screenshot", () => {
  it("finds pound prices and puts the lowest first", () => {
    expect(pricesIn("UberX £24.86\nComfort £31.20\nExec £45")).toEqual([2486, 3120, 4500]);
  });
  it("ignores small promo amounts and clock times", () => {
    expect(pricesIn("£2 off your next trip\n09:41\nUberX 18.50")).toEqual([1850]);
  });
  it("returns nothing when there is no price", () => {
    expect(pricesIn("Where to?")).toEqual([]);
  });
});
