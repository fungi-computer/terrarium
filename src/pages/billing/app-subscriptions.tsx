import { billingActions } from "@fungi.computer/agar/settings/billing";
import { useQuery } from "@tanstack/react-query";
import { useSettings } from "../../settings.js";
import { BillingCard } from "./billing-card.js";
import { PaymentMethod } from "./payment-method.js";
import { billingKey } from "./queries.js";

/** Whether this Team ever subscribed to an App in Bazaar. */
export function useAppSubscriptions() {
  const settings = useSettings();
  return useQuery({
    queryKey: billingKey("app-subscriptions"),
    queryFn: ({ signal }) =>
      settings.run(billingActions.appSubscriptions, {}, { signal }),
  });
}

/**
 * Where a Team owner cancels or changes a monthly App subscription bought in
 * Bazaar: Stripe's hosted page. A Team that never subscribed to an App has
 * nothing to manage and sees no card; one whose subscriptions cannot be read
 * keeps the way to cancel.
 */
export function AppSubscriptionsCard({
  owner,
  portalAvailable,
}: {
  owner: boolean;
  portalAvailable: boolean;
}) {
  const subscriptions = useAppSubscriptions();
  if (!subscriptions.isError && subscriptions.data?.subscribed !== true)
    return null;
  return (
    <BillingCard
      title="App subscriptions"
      actions={
        owner && portalAvailable ? (
          <PaymentMethod label="Manage subscription" />
        ) : null
      }
    >
      <p>
        Monthly Apps from Bazaar renew until you cancel. Cancelling keeps the
        App until the month you paid for ends.
      </p>
      {owner ? null : <p>The Team owner manages App subscriptions.</p>}
    </BillingCard>
  );
}
