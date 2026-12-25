import { failureMessage } from "@fungi.computer/agar/errors";
import { billingActions } from "@fungi.computer/agar/settings/billing";
import { Button } from "@fungi.computer/caps/components/button";
import { FieldError } from "@fungi.computer/caps/components/field";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type * as z from "zod";
import { useSettings } from "../../settings.js";
import { exactMoney } from "./money.js";
import { billingKey } from "./queries.js";
import { plural } from "./text.js";

type Outcome = z.output<typeof billingActions.checkout.output>;

/** What the host hands over when the person comes back from Stripe. */
export type CheckoutReturn = Readonly<{
  outcome: "success" | "canceled";
  sessionId: string | null;
}>;

function outcomeText(outcome: Outcome): string {
  const credit = outcome.kind === "credit";
  switch (outcome.status) {
    case "pending":
      return credit
        ? "Stripe hasn’t confirmed this credit payment yet. This page checks again automatically."
        : "Stripe hasn’t confirmed the paid seats yet. This page checks again automatically.";
    case "awaiting_fulfillment":
      return credit
        ? "Stripe confirmed payment. Billing is finishing the credit update; this page checks again automatically."
        : "Your payment went through. Your plan and its credit are on their way; this page checks again automatically.";
    case "fulfilled":
      return outcome.kind === "credit"
        ? `Credit purchase confirmed: ${exactMoney(outcome.usd)}.`
        : `Subscription confirmed: ${plural(outcome.paidSeats, "paid seat")} active.`;
    case "failed":
      return credit
        ? "Stripe reported that this credit payment failed. If you retried it, check the status again."
        : "Stripe couldn’t complete this subscription checkout. Paid seats were not activated.";
  }
}

function PaidCheckout({ sessionId }: { sessionId: string }) {
  const settings = useSettings();
  const cache = useQueryClient();
  const [startedAt] = useState(Date.now);
  const checkout = useQuery({
    queryKey: billingKey("checkout", sessionId),
    queryFn: ({ signal }) =>
      settings.run(billingActions.checkout, { sessionId }, { signal }),
    // Often at first, then slower, to at most every half minute.
    refetchInterval: ({ state: { data } }) =>
      data?.status === "pending" || data?.status === "awaiting_fulfillment"
        ? Math.min(
            30_000,
            1_000 * 2 ** Math.floor((Date.now() - startedAt) / 15_000),
          )
        : false,
  });
  const status = checkout.data?.status;
  useEffect(() => {
    if (status !== "fulfilled") return;
    for (const read of [
      "credit",
      "grants",
      "holder-credit",
      "subscription",
      "plan",
      "transactions",
    ])
      void cache.invalidateQueries({ queryKey: billingKey(read) });
  }, [cache, status]);
  const again = (label: string) => (
    <Button size="xs" variant="outline" onClick={() => void checkout.refetch()}>
      {label}
    </Button>
  );
  return (
    <div
      className="grid justify-items-start gap-sm"
      aria-live="polite"
      data-testid="billing-checkout-result"
      data-checkout-status={
        checkout.isPending ? "checking" : checkout.isError ? "error" : status
      }
    >
      {checkout.isPending ? (
        <p role="status">Checking Checkout status…</p>
      ) : checkout.isError ? (
        <>
          <FieldError>
            {failureMessage(
              "This Checkout's status couldn't be checked",
              checkout.error,
            )}
          </FieldError>
          {again("Retry Checkout status")}
        </>
      ) : (
        <>
          <p role="status">{outcomeText(checkout.data)}</p>
          {status === "failed" ? again("Check Checkout status") : null}
        </>
      )}
    </div>
  );
}

/** What became of the payment, after the person comes back from Stripe. */
export function CheckoutResult({ returned }: { returned: CheckoutReturn }) {
  if (returned.outcome === "success" && returned.sessionId !== null)
    return <PaidCheckout sessionId={returned.sessionId} />;
  return (
    <p
      role="status"
      data-testid="billing-checkout-result"
      data-checkout-status={
        returned.outcome === "success" ? "unknown" : "canceled"
      }
    >
      {returned.outcome === "success"
        ? "We couldn’t identify this Checkout, so its payment status can’t be verified here."
        : "You left Stripe before paying, so nothing was charged. Start again below whenever you like."}
    </p>
  );
}
