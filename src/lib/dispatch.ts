// Dispatch rules. Pure functions: the service layer feeds them data and acts on the answer.

export type DispatchMode = "single" | "multi";

export type Candidate = {
  driverId: string;
  /** Road ETA to the pickup in seconds. null = unknown (sorted last). */
  etaSeconds: number | null;
  status: "offline" | "available" | "busy";
  /** Approved + all three documents verified and in date + active vehicle. */
  eligible: boolean;
};

export type DispatchRequest = {
  mode: DispatchMode;
  /** Scheduled rides may be offered to eligible drivers who are not online right now. */
  scheduled: boolean;
  candidates: Candidate[];
  alreadyOffered: string[];
};

export function rankCandidates(req: DispatchRequest): Candidate[] {
  const offered = new Set(req.alreadyOffered);
  return req.candidates
    .filter((c) => c.eligible)
    .filter((c) => (req.scheduled ? true : c.status === "available"))
    .filter((c) => !offered.has(c.driverId))
    .sort((a, b) => {
      const ea = a.etaSeconds ?? Number.POSITIVE_INFINITY;
      const eb = b.etaSeconds ?? Number.POSITIVE_INFINITY;
      return ea === eb ? a.driverId.localeCompare(b.driverId) : ea - eb;
    });
}

export type DispatchDecision =
  | { action: "offer"; driverId: string }
  | { action: "unfulfilled" } // tell the customer: offer scheduling instead
  | { action: "admin_fallback" }; // multi-driver mode: operator assigns by hand

export function decideNextOffer(req: DispatchRequest): DispatchDecision {
  const ranked = rankCandidates(req);
  if (req.mode === "single") {
    // One driver only: a single offer, never re-offered.
    if (req.alreadyOffered.length > 0 || ranked.length === 0) return { action: "unfulfilled" };
    return { action: "offer", driverId: ranked[0].driverId };
  }
  if (ranked.length > 0) return { action: "offer", driverId: ranked[0].driverId };
  return { action: "admin_fallback" };
}

/** When should a scheduled ride be put out to drivers? */
export function scheduledDispatchDue(pickupTime: Date, leadMinutes: number, now: Date): boolean {
  return pickupTime.getTime() - now.getTime() <= leadMinutes * 60_000;
}

export function offerExpiry(now: Date, timeoutSeconds: number): Date {
  return new Date(now.getTime() + timeoutSeconds * 1000);
}
