import { billingActions } from "@fungi.computer/agar/settings/billing";
import { Button } from "@fungi.computer/caps/components/button";
import { useBillingQuestion } from "./use-billing-question.js";

/** Opens Stripe's page for the Team's card, invoices and App subscriptions. */
export function PaymentMethod({
  repair = false,
  label,
}: {
  /** A failed payment makes this the one thing to do. */
  repair?: boolean;
  label?: string | undefined;
}) {
  const portal = useBillingQuestion(
    billingActions.paymentMethod,
    "Payment settings couldn't be opened",
  );
  return (
    <Button
      type="button"
      size="xs"
      variant={repair ? "primary" : "ghost"}
      disabled={portal.isPending}
      onClick={() => {
        portal.mutate({});
      }}
    >
      {portal.isPending
        ? "Opening Stripe…"
        : (label ?? (repair ? "Update card" : "Manage payment method"))}
    </Button>
  );
}
