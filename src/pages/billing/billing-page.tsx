import { failureMessage } from "@fungi.computer/agar/errors";
import { billingActions } from "@fungi.computer/agar/settings/billing";
import { LoadingState } from "@fungi.computer/caps/blocks/loading-state";
import { Button } from "@fungi.computer/caps/components/button";
import { Card, CardContent } from "@fungi.computer/caps/components/card";
import { FieldError } from "@fungi.computer/caps/components/field";
import { Stat } from "@fungi.computer/caps/components/stat";
import { SettingsPageHead } from "@fungi.computer/tourtois/settings-item";
import { useQuery } from "@tanstack/react-query";
import { useSettings } from "../../settings.js";
import { AppSubscriptionsCard } from "./app-subscriptions.js";
import { AutoRefillCard } from "./auto-refill.js";
import { BillingCard } from "./billing-card.js";
import { ChannelUsageCard } from "./channel-usage.js";
import { CheckoutResult, type CheckoutReturn } from "./checkout-result.js";
import {
  CreditCard,
  creditSum,
  refillBlocked,
  type Credit,
} from "./credit-card.js";
import { CreditOnHoldCard } from "./credit-on-hold.js";
import { exactMoney, units } from "./money.js";
import {
  nextCharge,
  PlanCard,
  PlanControls,
  type NextCharge,
  type Plan,
  type Subscription,
} from "./plan-card.js";
import { billingKey } from "./queries.js";
import { SitePacksCard } from "./site-packs.js";
import { TransactionsCard } from "./transactions.js";
import "./billing.css";

/** A supplier can settle while the page stays open, so held credit is reread. */
function creditInterval(credit: Credit | undefined): number | false {
  if (credit === undefined) return false;
  if (credit.videoHold !== null)
    return Math.max(
      1_000,
      Math.min(30_000, credit.videoHold.releaseAt - Date.now()),
    );
  return units(credit.onHoldUsd) > 0n || credit.due !== null ? 30_000 : false;
}

function Summary({
  credit,
  creditFailed,
  charge,
}: {
  credit: Credit | undefined;
  creditFailed: boolean;
  charge: NextCharge;
}) {
  const sum = credit === undefined ? null : creditSum(credit);
  return (
    <Card density="compact" role="region" aria-label="Billing summary">
      <CardContent>
        <div className="billing-summary-grid">
          <Stat
            density="compact"
            label="Credit available"
            value={
              credit === undefined
                ? creditFailed
                  ? "—"
                  : "…"
                : exactMoney(credit.availableUsd)
            }
          />
          <Stat
            density="compact"
            label="Next charge"
            value={
              charge.words ? (
                <span className="billing-stat-words">{charge.value}</span>
              ) : (
                charge.value
              )
            }
            description={
              charge.description === undefined ? undefined : (
                <span className="billing-stat-note">{charge.description}</span>
              )
            }
          />
        </div>
        {sum === null ? null : <p className="billing-summary-note">{sum}</p>}
      </CardContent>
    </Card>
  );
}

export function BillingPage({
  returned = null,
}: {
  /** Set once, when the person comes back from Stripe. */
  returned?: CheckoutReturn | null;
}) {
  const settings = useSettings();
  const owner = settings.offers(billingActions.addCredit);
  const availability = useQuery({
    queryKey: billingKey("availability"),
    queryFn: ({ signal }) =>
      settings.run(billingActions.availability, {}, { signal }),
  });
  const credit = useQuery({
    queryKey: billingKey("credit"),
    queryFn: ({ signal }) =>
      settings.run(billingActions.credit, {}, { signal }),
    refetchInterval: ({ state }) => creditInterval(state.data),
  });
  const plan = useQuery<Plan>({
    queryKey: billingKey("plan"),
    queryFn: ({ signal }) => settings.run(billingActions.plan, {}, { signal }),
  });
  const subscription = useQuery<Subscription>({
    queryKey: billingKey("subscription"),
    queryFn: ({ signal }) =>
      settings.run(billingActions.subscription, {}, { signal }),
  });
  const onHold = credit.data !== undefined && units(credit.data.onHoldUsd) > 0n;
  const manageable = availability.data?.subscriptionManagement ?? false;
  const planCard =
    plan.isPending || subscription.isPending ? (
      <LoadingState message="Loading plan…" />
    ) : plan.isSuccess && subscription.isSuccess ? (
      <PlanCard
        plan={plan.data}
        subscription={subscription.data}
        owner={owner}
        availabilityPending={availability.isPending}
        controls={
          availability.data === undefined ? null : (
            <PlanControls
              plan={plan.data}
              subscription={subscription.data}
              available={availability.data}
            />
          )
        }
      />
    ) : (
      <BillingCard title="Plan">
        <FieldError>Plan details are unavailable.</FieldError>
        <Button
          size="xs"
          variant="outline"
          onClick={() => {
            void plan.refetch();
            void subscription.refetch();
          }}
        >
          Retry plan
        </Button>
      </BillingCard>
    );
  return (
    <section className="billing">
      <SettingsPageHead
        title="Billing"
        intro="Your plan, credit and payments for this Team."
      />
      {returned === null ? null : <CheckoutResult returned={returned} />}
      {availability.data?.providerUnreachable === true ? (
        <p role="status">
          Fungi can't use Stripe right now, so paying and card changes won't
          work. What you see here is what Fungi has saved, and you can still
          turn auto-refill off.
        </p>
      ) : null}
      {availability.isError ? (
        <div className="grid justify-items-start gap-sm">
          <FieldError>
            {failureMessage("Payments couldn't be checked", availability.error)}
          </FieldError>
          <Button
            size="xs"
            variant="outline"
            onClick={() => void availability.refetch()}
          >
            Retry billing availability
          </Button>
        </div>
      ) : null}
      <Summary
        credit={credit.data}
        creditFailed={credit.isError}
        charge={nextCharge(plan, subscription)}
      />
      <div className="billing-columns">
        <div className="billing-stack">
          <CreditCard
            owner={owner}
            credit={credit}
            plan={plan.data}
            availability={availability}
          />
          {onHold ? <CreditOnHoldCard credit={credit.data} /> : null}
          <SitePacksCard
            owner={owner}
            pro={plan.data?.plan === "pro"}
            availableUsd={credit.data?.availableUsd}
          />
        </div>
        <div className="billing-stack">
          {planCard}
          <AppSubscriptionsCard owner={owner} portalAvailable={manageable} />
          <AutoRefillCard
            owner={owner}
            blocked={refillBlocked(credit.data?.reversal ?? null)}
            paymentMethodAvailable={manageable}
            subscribed={subscription.data != null}
          />
          {/* Beside the tall Credit card; last in a phone's one column. */}
          <ChannelUsageCard className="billing-last" />
        </div>
      </div>
      <TransactionsCard />
    </section>
  );
}
