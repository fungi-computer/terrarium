import { billingActions } from "@fungi.computer/agar/settings/billing";
import { SettingsRefusal } from "@fungi.computer/agar/settings";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type * as z from "zod";
import { useSettings } from "../../settings.js";
import { notice } from "../shared/notice.js";
import { useReplayKey } from "../shared/replay-key.js";
import { useQuestion } from "../shared/use-question.js";
import { useBillingQuestion } from "./use-billing-question.js";
import { BillingCard, BillingDetails, BillingRow } from "./billing-card.js";
import { HolderRow } from "./holder-row.js";
import { centsMoney, units, usdOf } from "./money.js";
import { PaymentMethod } from "./payment-method.js";
import { billingKey } from "./queries.js";
import { longDay, plural } from "./text.js";

export type Plan = z.output<typeof billingActions.plan.output>;
export type Subscription = z.output<typeof billingActions.subscription.output>;
export type Availability = z.output<typeof billingActions.availability.output>;

const planNames = { free: "Pay as you go", pro: "Microdose" } as const;

/** What a number of seats costs each month. */
const seatsCost = (plan: Plan, seats: number): string =>
  centsMoney(usdOf(units(plan.pricing.seatUsd) * BigInt(seats)));

/** Microdose is paused because Stripe could not take its payment. */
export function proPaymentFailed(subscription: Subscription): boolean {
  return (
    subscription?.status === "past_due" ||
    subscription?.status === "unpaid" ||
    subscription?.status === "incomplete"
  );
}

/** Still charged at an earlier price, which no longer gives the plan. */
const atOlderPrice = (subscription: Subscription): boolean =>
  subscription !== null &&
  subscription.atOlderPrice === true &&
  !subscriptionEnded(subscription);

/** One that ended, or whose first payment never came, charges nothing more. */
export function subscriptionEnded(
  subscription: NonNullable<Subscription>,
): boolean {
  return (
    subscription.status === "canceled" ||
    subscription.status === "incomplete_expired"
  );
}

/** Upgrade and cancellation; seats themselves follow members. */
export function PlanControls({
  plan,
  subscription,
  available,
}: {
  plan: Plan;
  subscription: Subscription;
  available: Availability;
}) {
  const settings = useSettings();
  const cache = useQueryClient();
  const pending = useReplayKey();
  const upgrade = useBillingQuestion(
    billingActions.upgrade,
    "The upgrade couldn't be started",
  );
  const renews = (cancelAtPeriodEnd: boolean) => {
    // Stripe accepted it. Our own copy follows with its webhook, so a reload
    // now would show the old answer.
    cache.setQueryData(
      billingKey("subscription"),
      (current: Subscription | undefined) =>
        current ? { ...current, cancelAtPeriodEnd } : current,
    );
  };
  const keep = useQuestion(billingActions.keepPro, {
    failed: "Microdose couldn't be kept",
    onClosed: async (answer) => {
      if (answer?.outcome === "done") renews(false);
      else await cache.invalidateQueries({ queryKey: billingKey() });
    },
  });
  const cancel = useMutation({
    mutationFn: async () => {
      const { requestId } = pending.begin({});
      try {
        await settings.run(billingActions.cancelPro, {}, { requestId });
        pending.clear();
      } catch (error) {
        // An answer ends this request; only a lost one is asked again.
        if (error instanceof SettingsRefusal && error.status < 500)
          pending.clear();
        throw error;
      }
    },
    onSuccess: () => {
      renews(true);
    },
    onError: (error) => {
      notice.failed("Microdose couldn't be cancelled", error);
    },
  });
  if (subscription === null || subscriptionEnded(subscription)) {
    // A token holding pays for the owner's seat; this buys the others.
    const seats = Math.max(1, plan.members - plan.coveredSeats);
    return available.subscriptionCheckout ? (
      <Button
        size="xs"
        loading={upgrade.isPending}
        onClick={() => {
          upgrade.mutate({});
        }}
      >
        {plan.coveredSeats > 0
          ? `Add ${seats === 1 ? "a seat" : plural(seats, "seat")}`
          : `Upgrade to Microdose · ${plural(seats, "seat")}`}{" "}
        · {seatsCost(plan, seats)}/month
      </Button>
    ) : (
      <p>Upgrading is unavailable right now.</p>
    );
  }
  if (!available.subscriptionManagement)
    return <p>Subscription management is unavailable.</p>;
  const failed = proPaymentFailed(subscription);
  // Nobody is left to pay for: keeping it would charge for a covered seat.
  const covered = plan.coveredSeats >= plan.members;
  if (subscription.cancelAtPeriodEnd)
    return failed ? (
      <PaymentMethod repair />
    ) : !covered &&
      !atOlderPrice(subscription) &&
      settings.offers(billingActions.keepPro) ? (
      <Button
        size="xs"
        loading={keep.isPending}
        onClick={() => {
          keep.mutate({});
        }}
      >
        Keep Microdose
      </Button>
    ) : null;
  return (
    <>
      {failed ? (
        <PaymentMethod repair />
      ) : (
        <p>
          {atOlderPrice(subscription)
            ? "Cancelling stops the charges at the end of the paid period."
            : plan.coveredSeats > 0
              ? "Cancelling stops the charges. Microdose stays on from your token holding."
              : "Cancelling keeps Microdose until the end of the paid period."}
        </p>
      )}
      {/* The Terms name this action; the two change together. */}
      <Button
        size="xs"
        variant="ghost"
        disabled={cancel.isPending}
        onClick={() => {
          cancel.mutate();
        }}
      >
        Cancel at period end
      </Button>
    </>
  );
}

/**
 * What the holding covers, what else is paid for, and what changes when it
 * ends. It ends at a failing daily check, so no date can be named before then.
 */
function HeldSeat({ plan }: { plan: Plan }) {
  const price = centsMoney(plan.pricing.seatUsd);
  const all = `${plural(plan.members, "seat")}, ${seatsCost(plan, plan.members)} a month`;
  if (plan.paidSeats === 0)
    return (
      <p role="status">
        The owner&apos;s seat is covered by their token holding, with{" "}
        {centsMoney(plan.pricing.includedPerSeatUsd)} of credit a month. Each
        other member needs a seat at {price} a month.
      </p>
    );
  if (plan.paidSeats >= plan.members)
    return (
      <p role="status">
        The owner&apos;s token holding already covers their seat, so this Team
        pays for a seat it doesn&apos;t need yet.{" "}
        {plan.members === 1
          ? "Keep it for your next member, or cancel the subscription and Microdose stays."
          : "The subscription is being lowered by one seat."}
      </p>
    );
  return (
    <p role="status">
      The owner&apos;s seat is covered by their token holding. If their wallet
      stops passing the daily check, the subscription goes back to {all}, and
      the rest of the period is charged at once.
    </p>
  );
}

/** The Team's plan on one line, its actions, and what each plan includes. */
export function PlanCard({
  plan,
  subscription,
  owner,
  availabilityPending,
  controls,
}: {
  plan: Plan;
  subscription: Subscription;
  owner: boolean;
  availabilityPending: boolean;
  controls: ReactNode;
}) {
  const { pricing } = plan;
  const pro = plan.plan === "pro";
  const failed = proPaymentFailed(subscription);
  const older = atOlderPrice(subscription);
  const held = pro && plan.coveredSeats > 0;
  /** Pro with nothing to pay for it: the holding alone. */
  const heldAlone = held && plan.paidSeats === 0;
  const paysSeats = (pro && !heldAlone) || failed;
  // With the paid seats paused, the holding covers only its own.
  const seats = heldAlone
    ? failed
      ? ` · ${String(plan.coveredSeats)} covered by a token holding`
      : " · covered by a token holding"
    : pro
      ? ` · ${plural(plan.paidSeats, "paid seat")}`
      : "";
  const expectedSeats = Math.max(1, plan.members - plan.coveredSeats);
  return (
    <BillingCard
      title={`Plan · ${
        heldAlone
          ? "Microdose, from a token holding"
          : failed
            ? "Microdose, payment failed"
            : planNames[plan.plan]
      }`}
    >
      <DataList density="compact" aria-label="Current plan">
        <BillingRow
          data-testid="billing-plan-summary"
          label={`${plural(plan.members, "member")}${seats}`}
        >
          {older ? (
            "Earlier price"
          ) : (
            <>
              {paysSeats ? centsMoney(pricing.seatUsd) : "$0"}
              <span className="billing-quiet">
                {paysSeats ? " / seat / month" : " monthly fee"}
              </span>
            </>
          )}
        </BillingRow>
      </DataList>
      {held && !failed && !subscription?.cancelAtPeriodEnd ? (
        <HeldSeat plan={plan} />
      ) : null}
      {held && failed ? (
        <p role="alert">
          Your Microdose payment didn&apos;t go through, so your paid seats are
          paused. Your token holding still covers the owner&apos;s seat; update
          the card below to bring the others back.
        </p>
      ) : null}
      {older && subscription !== null ? (
        <p role="status">
          {subscription.cancelAtPeriodEnd
            ? `Your plan at an earlier price ends on ${longDay.format(subscription.currentPeriodEnd)}. After that you can upgrade to Microdose.`
            : "Your plan is at an earlier price. It is still charged and no longer gives Microdose. Cancel it, then upgrade again once it ends."}
        </p>
      ) : failed && !held ? (
        <p role="alert">
          {subscription?.status === "past_due"
            ? "Your Microdose payment didn't go through. Stripe will try again. "
            : subscription?.status === "unpaid"
              ? "Your Microdose payment didn't go through, and Stripe has stopped trying. "
              : "Your first Microdose payment hasn't gone through. "}
          Until it does, Microdose is paused and adds no included credit.
          Purchased credit still works.
        </p>
      ) : held && subscription?.cancelAtPeriodEnd ? (
        <p role="status">
          Your subscription ends {longDay.format(subscription.currentPeriodEnd)}
          . Microdose stays on, from your token holding
          {plan.members > 1 ? ", which covers one seat" : ""}.
        </p>
      ) : pro && subscription?.cancelAtPeriodEnd ? (
        <p role="status">
          Microdose until {longDay.format(subscription.currentPeriodEnd)}. After
          that, this Team pays as it goes.
        </p>
      ) : pro && !heldAlone && plan.paidSeats !== expectedSeats ? (
        <p role="status">
          Seat changes are syncing with your subscription. Added seats become
          active once their payment succeeds.
        </p>
      ) : null}
      {!owner ? (
        <p>The Team owner manages the plan.</p>
      ) : availabilityPending ? (
        <p role="status">Checking plan actions…</p>
      ) : (
        <div className="billing-actions">{controls}</div>
      )}
      <HolderRow />
      <BillingDetails summary="Plan details">
        <h3>Microdose</h3>
        <p>
          {centsMoney(pricing.seatUsd)} per seat per month. Seats follow your
          Team&apos;s members.
        </p>
        <ul>
          <li>
            {centsMoney(pricing.includedPerSeatUsd)} of usage credit per seat,
            every month
          </li>
          <li>Included credit is spent first and resets each month</li>
          <li>Invite more members</li>
          <li>{plural(pricing.sites, "Site")}, and more with Site packs</li>
          <li>No Agent or Computer count cap with credit</li>
        </ul>
        <h3>Pay as you go</h3>
        <p>$0 monthly fee. Add credit and pay for what you use.</p>
        <ul>
          <li>{plural(pricing.freeMembers, "member")}</li>
          <li>{plural(pricing.freeSites, "Site")}, and more with Site packs</li>
          <li>No Agent or Computer count cap with credit</li>
          <li>Hosted usage requires credit</li>
          <li>Bring your own model key</li>
        </ul>
      </BillingDetails>
    </BillingCard>
  );
}

/** The summary's second figure; `words` when it is not a number. */
export type NextCharge = Readonly<{
  value: string;
  words: boolean;
  description?: string;
}>;

type Read<T> = Readonly<{ data: T | undefined; isError: boolean }>;

/** When the Team is next charged, from its plan and subscription reads. */
export function nextCharge(
  plan: Read<Plan>,
  subscription: Read<Subscription>,
): NextCharge {
  if (plan.data === undefined || subscription.data === undefined)
    return {
      words: false,
      value: plan.isError || subscription.isError ? "—" : "…",
    };
  const current = subscription.data;
  if (proPaymentFailed(current))
    return {
      words: true,
      value: "Payment failed",
      description: "Update the card for Microdose",
    };
  if (current === null || subscriptionEnded(current))
    return { words: true, value: "None", description: "No monthly fee" };
  if (atOlderPrice(current) && !current.cancelAtPeriodEnd)
    return {
      words: true,
      value: longDay.format(current.currentPeriodEnd),
      description: "A plan at an earlier price",
    };
  if (current.cancelAtPeriodEnd)
    return {
      words: true,
      value: "None",
      description:
        plan.data.plan !== "pro"
          ? "No monthly fee"
          : `${plan.data.coveredSeats > 0 ? "Subscription" : "Microdose"} ends ${longDay.format(current.currentPeriodEnd)}`,
    };
  return {
    words: true,
    value: longDay.format(current.currentPeriodEnd),
    description: `${seatsCost(plan.data, plan.data.paidSeats)} for ${plural(plan.data.paidSeats, "seat")}`,
  };
}
