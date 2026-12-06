"use client";
import { useMemo, useState } from "react";
import { loadStripe } from "@stripe/stripe-js";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";

/** Stripe card step. The card is only authorised (held) here; it is charged when the trip ends. */
export function PayStep({ publishableKey, clientSecret, returnUrl, onDone, holdLabel }: { publishableKey: string; clientSecret: string; returnUrl: string; onDone: () => void; holdLabel: string }) {
  const stripe = useMemo(() => loadStripe(publishableKey), [publishableKey]);
  return (
    <Elements stripe={stripe} options={{ clientSecret, appearance: { theme: "stripe", variables: { colorPrimary: "#0b1a33", borderRadius: "12px" } } }}>
      <Inner returnUrl={returnUrl} onDone={onDone} holdLabel={holdLabel} />
    </Elements>
  );
}

function Inner({ returnUrl, onDone, holdLabel }: { returnUrl: string; onDone: () => void; holdLabel: string }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError("");
    const { error } = await stripe.confirmPayment({ elements, confirmParams: { return_url: returnUrl }, redirect: "if_required" });
    if (error) {
      setError(error.message ?? "Your card was not accepted.");
      setBusy(false);
    } else onDone();
  };
  return (
    <form onSubmit={pay} className="space-y-3">
      <p className="text-sm text-muted">We hold {holdLabel} on your card now. You are charged the final fare only when the trip ends. Any unused hold is released.</p>
      <PaymentElement />
      {error && <p className="text-sm text-danger">{error}</p>}
      <button className="btn-primary w-full" disabled={busy || !stripe}>{busy ? "Authorising…" : "Authorise card and request ride"}</button>
    </form>
  );
}
