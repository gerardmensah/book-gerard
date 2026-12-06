import { describe, expect, it } from "vitest";
import { decideNextOffer, offerExpiry, rankCandidates, scheduledDispatchDue, type Candidate } from "@/lib/dispatch";

const c = (driverId: string, etaSeconds: number | null, over: Partial<Candidate> = {}): Candidate => ({ driverId, etaSeconds, status: "available", eligible: true, ...over });

describe("dispatch", () => {
  it("single mode: offers to the one driver", () => {
    expect(decideNextOffer({ mode: "single", scheduled: false, candidates: [c("gerard", 300)], alreadyOffered: [] })).toEqual({ action: "offer", driverId: "gerard" });
  });

  it("single mode: after a decline or timeout the customer is offered scheduling, never a re-offer", () => {
    expect(decideNextOffer({ mode: "single", scheduled: false, candidates: [c("gerard", 300)], alreadyOffered: ["gerard"] })).toEqual({ action: "unfulfilled" });
  });

  it("single mode: offline driver means unfulfilled", () => {
    expect(decideNextOffer({ mode: "single", scheduled: false, candidates: [c("gerard", 300, { status: "offline" })], alreadyOffered: [] })).toEqual({ action: "unfulfilled" });
  });

  it("multi mode: nearest by road ETA first", () => {
    const candidates = [c("far", 900), c("near", 120), c("mid", 400)];
    expect(rankCandidates({ mode: "multi", scheduled: false, candidates, alreadyOffered: [] }).map((x) => x.driverId)).toEqual(["near", "mid", "far"]);
  });

  it("multi mode: offers one at a time, skipping drivers already asked", () => {
    const candidates = [c("far", 900), c("near", 120), c("mid", 400)];
    const req = { mode: "multi" as const, scheduled: false, candidates };
    expect(decideNextOffer({ ...req, alreadyOffered: [] })).toEqual({ action: "offer", driverId: "near" });
    expect(decideNextOffer({ ...req, alreadyOffered: ["near"] })).toEqual({ action: "offer", driverId: "mid" });
    expect(decideNextOffer({ ...req, alreadyOffered: ["near", "mid"] })).toEqual({ action: "offer", driverId: "far" });
    expect(decideNextOffer({ ...req, alreadyOffered: ["near", "mid", "far"] })).toEqual({ action: "admin_fallback" });
  });

  it("never dispatches a driver whose documents are not valid, however close", () => {
    const candidates = [c("unverified", 30, { eligible: false }), c("ok", 800)];
    expect(decideNextOffer({ mode: "multi", scheduled: false, candidates, alreadyOffered: [] })).toEqual({ action: "offer", driverId: "ok" });
    expect(decideNextOffer({ mode: "single", scheduled: false, candidates: [candidates[0]], alreadyOffered: [] })).toEqual({ action: "unfulfilled" });
  });

  it("skips busy and offline drivers for ride-now", () => {
    const candidates = [c("busy", 60, { status: "busy" }), c("off", 90, { status: "offline" }), c("free", 500)];
    expect(decideNextOffer({ mode: "multi", scheduled: false, candidates, alreadyOffered: [] })).toEqual({ action: "offer", driverId: "free" });
  });

  it("scheduled rides can be offered to an eligible driver who is offline", () => {
    const candidates = [c("off", null, { status: "offline" })];
    expect(decideNextOffer({ mode: "single", scheduled: true, candidates, alreadyOffered: [] })).toEqual({ action: "offer", driverId: "off" });
  });

  it("unknown ETA sorts last; ties are stable", () => {
    const candidates = [c("unknown", null), c("b", 100), c("a", 100)];
    expect(rankCandidates({ mode: "multi", scheduled: false, candidates, alreadyOffered: [] }).map((x) => x.driverId)).toEqual(["a", "b", "unknown"]);
  });

  it("knows when a scheduled ride is due for dispatch", () => {
    const now = new Date("2026-06-10T10:00:00Z");
    expect(scheduledDispatchDue(new Date("2026-06-10T10:45:00Z"), 30, now)).toBe(false);
    expect(scheduledDispatchDue(new Date("2026-06-10T10:30:00Z"), 30, now)).toBe(true);
    expect(scheduledDispatchDue(new Date("2026-06-10T09:00:00Z"), 30, now)).toBe(true);
  });

  it("sets the offer timeout", () => {
    expect(offerExpiry(new Date("2026-06-10T10:00:00Z"), 60).toISOString()).toBe("2026-06-10T10:01:00.000Z");
  });
});
