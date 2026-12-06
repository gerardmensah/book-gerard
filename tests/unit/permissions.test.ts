import { describe, expect, it } from "vitest";
import {
  canAccessArea, canCancelBooking, canCreateBooking, canDriverAct, canRateBooking, canViewBooking, checkDriverEligibility, expiryAlertDue,
  type Actor, type BookingAccess, type DriverDoc,
} from "@/lib/permissions";
import { bookingConfirmation } from "@/lib/notifications/templates";

const customer: Actor = { userId: "u-cust", role: "customer" };
const other: Actor = { userId: "u-other", role: "customer" };
const driver: Actor = { userId: "u-drv", role: "driver", driverId: "d-1" };
const driver2: Actor = { userId: "u-drv2", role: "driver", driverId: "d-2" };
const hotel: Actor = { userId: "u-hotel", role: "hotel_account", businessAccountId: "biz-1" };
const hotel2: Actor = { userId: "u-hotel2", role: "hotel_account", businessAccountId: "biz-2" };
const admin: Actor = { userId: "u-admin", role: "admin" };
const ownerOperator: Actor = { userId: "u-admin", role: "admin", driverId: "d-1" };

const booking = (over: Partial<BookingAccess> = {}): BookingAccess => ({ customer_id: "u-cust", booked_by: "u-cust", business_account_id: null, driver_id: "d-1", status: "accepted", ...over });
const hotelBooking = booking({ customer_id: null, booked_by: "u-hotel", business_account_id: "biz-1" });

describe("areas", () => {
  it("keeps each role in its own area", () => {
    expect(canAccessArea("customer", "admin")).toBe(false);
    expect(canAccessArea("customer", "driver")).toBe(false);
    expect(canAccessArea("driver", "admin")).toBe(false);
    expect(canAccessArea("hotel_account", "business")).toBe(true);
    expect(canAccessArea("hotel_account", "admin")).toBe(false);
    expect(canAccessArea("admin", "admin")).toBe(true);
    expect(canAccessArea(null, "customer")).toBe(false);
  });
});

describe("bookings", () => {
  it("customers see only their own bookings", () => {
    expect(canViewBooking(customer, booking())).toBe(true);
    expect(canViewBooking(other, booking())).toBe(false);
  });
  it("hotels see only their own account's bookings", () => {
    expect(canViewBooking(hotel, hotelBooking)).toBe(true);
    expect(canViewBooking(hotel2, hotelBooking)).toBe(false);
    expect(canViewBooking(hotel, booking())).toBe(false);
  });
  it("drivers see only trips assigned to them", () => {
    expect(canViewBooking(driver, booking())).toBe(true);
    expect(canViewBooking(driver2, booking())).toBe(false);
    expect(canViewBooking(driver, booking({ driver_id: null, status: "requested" }))).toBe(false);
  });
  it("admin sees everything", () => {
    expect(canViewBooking(admin, booking())).toBe(true);
    expect(canViewBooking(admin, hotelBooking)).toBe(true);
  });

  it("only the assigned driver moves a trip on, one step at a time", () => {
    expect(canDriverAct(driver, booking({ status: "accepted" }), "en_route")).toBe(true);
    expect(canDriverAct(driver, booking({ status: "accepted" }), "arrived")).toBe(false);
    expect(canDriverAct(driver, booking({ status: "accepted" }), "complete")).toBe(false);
    expect(canDriverAct(driver, booking({ status: "on_board" }), "complete")).toBe(true);
    expect(canDriverAct(driver2, booking({ status: "accepted" }), "en_route")).toBe(false);
    expect(canDriverAct(customer, booking({ status: "accepted" }), "en_route")).toBe(false);
    expect(canDriverAct(admin, booking({ status: "accepted" }), "en_route")).toBe(false);
    expect(canDriverAct(ownerOperator, booking({ status: "accepted" }), "en_route")).toBe(true);
  });

  it("no trip can start from a booking that was never accepted (no street pickups)", () => {
    for (const status of ["pending_payment", "requested", "scheduled", "cancelled", "unfulfilled"] as const) {
      for (const action of ["en_route", "arrived", "on_board", "complete"] as const) {
        expect(canDriverAct(driver, booking({ status }), action)).toBe(false);
      }
    }
  });

  it("cancel rules", () => {
    expect(canCancelBooking(customer, booking({ status: "accepted" }))).toBe(true);
    expect(canCancelBooking(customer, booking({ status: "on_board" }))).toBe(false);
    expect(canCancelBooking(customer, booking({ status: "completed" }))).toBe(false);
    expect(canCancelBooking(other, booking())).toBe(false);
    expect(canCancelBooking(driver, booking())).toBe(false);
    expect(canCancelBooking(admin, booking({ status: "on_board" }))).toBe(true);
    expect(canCancelBooking(admin, booking({ status: "cancelled" }))).toBe(false);
    expect(canCancelBooking(hotel, hotelBooking)).toBe(true);
    expect(canCancelBooking(hotel2, hotelBooking)).toBe(false);
  });

  it("rating: owner only, completed only", () => {
    expect(canRateBooking(customer, booking({ status: "completed" }))).toBe(true);
    expect(canRateBooking(customer, booking({ status: "on_board" }))).toBe(false);
    expect(canRateBooking(other, booking({ status: "completed" }))).toBe(false);
    expect(canRateBooking(driver, booking({ status: "completed" }))).toBe(false);
  });

  it("who can create which booking", () => {
    expect(canCreateBooking(customer, { forBusiness: false, onAccount: false })).toBe(true);
    expect(canCreateBooking(customer, { forBusiness: false, onAccount: true })).toBe(false);
    expect(canCreateBooking(hotel, { forBusiness: true, onAccount: true })).toBe(true);
    expect(canCreateBooking({ userId: "x", role: "hotel_account" }, { forBusiness: true, onAccount: true })).toBe(false);
    expect(canCreateBooking(driver, { forBusiness: false, onAccount: false })).toBe(false);
  });
});

describe("driver documents", () => {
  const today = new Date("2026-06-10T12:00:00Z");
  const good: DriverDoc[] = [
    { doc_type: "phv_driver_licence", status: "verified", expires_on: "2027-01-01" },
    { doc_type: "vehicle_licence", status: "verified", expires_on: "2027-01-01" },
    { doc_type: "insurance", status: "verified", expires_on: "2026-06-10" },
  ];
  it("lets a fully verified, approved driver go available (expiry day itself still counts)", () => {
    expect(checkDriverEligibility({ approval: "approved", hasActiveVehicle: true, docs: good }, today)).toEqual({ ok: true, problems: [] });
  });
  it("blocks on an expired document", () => {
    const docs = [...good.slice(0, 2), { ...good[2], expires_on: "2026-06-09" }];
    const r = checkDriverEligibility({ approval: "approved", hasActiveVehicle: true, docs }, today);
    expect(r.ok).toBe(false);
    expect(r.problems[0]).toContain("insurance: expired");
  });
  it("blocks on an unverified or missing document", () => {
    const pending = [...good.slice(0, 2), { ...good[2], status: "pending" as const, expires_on: "2027-01-01" }];
    expect(checkDriverEligibility({ approval: "approved", hasActiveVehicle: true, docs: pending }, today).problems[0]).toContain("waiting to be verified");
    expect(checkDriverEligibility({ approval: "approved", hasActiveVehicle: true, docs: good.slice(0, 2) }, today).problems[0]).toContain("not uploaded");
  });
  it("a newer valid document clears an old expired one", () => {
    const docs = [...good, { doc_type: "insurance" as const, status: "verified" as const, expires_on: "2025-01-01" }];
    expect(checkDriverEligibility({ approval: "approved", hasActiveVehicle: true, docs }, today).ok).toBe(true);
  });
  it("blocks pending or suspended drivers and drivers with no vehicle", () => {
    expect(checkDriverEligibility({ approval: "pending", hasActiveVehicle: true, docs: good }, today).ok).toBe(false);
    expect(checkDriverEligibility({ approval: "suspended", hasActiveVehicle: true, docs: good }, today).ok).toBe(false);
    expect(checkDriverEligibility({ approval: "approved", hasActiveVehicle: false, docs: good }, today).ok).toBe(false);
  });
  it("sends expiry alerts at 30, 7 and 1 days, once each", () => {
    expect(expiryAlertDue("2026-07-25", today, [])).toBe(null); // 45 days
    expect(expiryAlertDue("2026-07-10", today, [])).toBe(30);
    expect(expiryAlertDue("2026-07-05", today, [30])).toBe(null); // 25 days, 30 already sent
    expect(expiryAlertDue("2026-06-17", today, [30])).toBe(7);
    expect(expiryAlertDue("2026-06-11", today, [30, 7])).toBe(1);
    expect(expiryAlertDue("2026-06-11", today, [30, 7, 1])).toBe(null);
    expect(expiryAlertDue("2026-06-12", today, [])).toBe(7); // late start: most urgent window first
    expect(expiryAlertDue("2026-06-01", today, [])).toBe(null); // already expired
  });
});

describe("TfL booking confirmation", () => {
  it("contains every required detail, in email and SMS", () => {
    const m = bookingConfirmation(
      {
        operator_name: "Mensah Labs", tfl_operator_licence: "OP-12345", driver_name: "Gerard", driver_phv_licence: "PHV-777",
        vehicle_make: "Toyota", vehicle_model: "Prius", vehicle_colour: "Black", vehicle_registration: "AB12 CDE",
        pickup_time: "2026-06-10T13:00:00Z", pickup_address: "A", dropoff_address: "B", fare_pence: 2350, reference: "BG-TEST", support_phone: "020", support_email: "help@x.test",
      },
      false,
    );
    for (const body of [m.text, m.sms]) {
      for (const must of ["Mensah Labs", "OP-12345", "Gerard", "PHV-777", "Toyota", "Prius", "Black", "AB12 CDE", "14:00", "£23.50"]) {
        expect(body).toContain(must);
      }
    }
    expect(m.text).not.toContain("DEMO");
    expect(bookingConfirmation({ operator_name: "x", tfl_operator_licence: "", driver_name: "", driver_phv_licence: "", vehicle_make: "", vehicle_model: "", vehicle_colour: "", vehicle_registration: "", pickup_time: "2026-06-10T13:00:00Z", pickup_address: "", dropoff_address: "", fare_pence: 1, reference: "r", support_phone: "", support_email: "" }, true).sms).toContain("DEMO");
  });
});
