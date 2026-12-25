import { failureMessage } from "@fungi.computer/agar/errors";
import { billingActions } from "@fungi.computer/agar/settings/billing";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { FieldError } from "@fungi.computer/caps/components/field";
import { Switch } from "@fungi.computer/caps/components/switch";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type * as z from "zod";
import { useSettings } from "../../settings.js";
import { notice } from "../shared/notice.js";
import { newRequestId } from "../shared/request-id.js";
import { useBillingQuestion } from "./use-billing-question.js";
import { BillingCard, BillingRow } from "./billing-card.js";
import { exactMoney } from "./money.js";
import { useAppSubscriptions } from "./app-subscriptions.js";
import { PaymentMethod } from "./payment-method.js";
import { billingKey } from "./queries.js";

type Refill = z.output<typeof billingActions.refill.output>;
type Configuration = NonNullable<Refill["configuration"]>;
type Attempt = NonNullable<Refill["attempt"]>;

const refillExplanation =
  "Charges the Team's saved card when its credit falls below the threshold.";
const refillOffer = "Add credit automatically when you run low.";

const attemptTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});
const attemptMessages = {
  prepared: "A refill is being prepared. Credit has not been confirmed.",
  processing: "The refill payment is processing. Credit remains pending.",
  requires_action:
    "The refill payment requires action. Manage the saved payment method, then save the amounts again to resume refills. Credit remains pending.",
  failed:
    "The refill payment failed. Manage the saved payment method, then save the amounts again to resume refills. No credit was added.",
  succeeded: "The refill payment was confirmed.",
  canceled: "The refill payment was canceled. No credit was added.",
} satisfies Record<Attempt["status"], string>;

/** Billing turned it off by itself, so the owner reads why. */
const turnedOffMessages = {
  dispute:
    "We turned auto-refill off because a card payment was disputed, so your Agents stop when credit runs out.",
  refund:
    "We turned auto-refill off because a payment was refunded in full, so your Agents stop when credit runs out.",
} satisfies Record<NonNullable<Configuration["turnedOffBy"]>, string>;

function LatestRefill({ attempt }: { attempt: Attempt }) {
  const wrong =
    attempt.status === "failed" || attempt.status === "requires_action";
  return (
    <div className="grid gap-xs">
      <p>Latest refill: {exactMoney(attempt.usd)}</p>
      <p role={wrong ? "alert" : "status"}>{attemptMessages[attempt.status]}</p>
      <p>
        Updated{" "}
        <time dateTime={new Date(attempt.updatedAt).toISOString()}>
          {attemptTime.format(attempt.updatedAt)}
        </time>
      </p>
    </div>
  );
}

export function AutoRefillCard({
  owner,
  blocked,
  paymentMethodAvailable,
  subscribed,
}: {
  owner: boolean;
  /** Why it cannot be turned on now, in words for the person. */
  blocked: string | null;
  paymentMethodAvailable: boolean;
  /** Whether the Team ever had Pro. */
  subscribed: boolean;
}) {
  const settings = useSettings();
  // Stripe makes invoices for subscriptions, not for credit bought once.
  const invoices =
    useAppSubscriptions().data?.subscribed === true || subscribed;
  const cache = useQueryClient();
  const queryKey = billingKey("refill");
  const refill = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      settings.run(billingActions.refill, {}, { signal }),
    // A refill starts and settles without the person, so the card follows it.
    refetchInterval: ({ state: { data } }) =>
      data?.attempt?.status === "prepared" ||
      data?.attempt?.status === "processing"
        ? 5_000
        : data?.configuration?.enabled
          ? 30_000
          : false,
  });
  const attempt = refill.data?.attempt ?? null;
  const configuration = refill.data?.configuration ?? null;
  const on = configuration?.enabled === true;
  // One that is on can always be turned off.
  const locked = blocked !== null && !on;

  // Turning it on, or changing it, can lead to a charge: the host's own form
  // asks for that. Turning it off never does.
  const form = useBillingQuestion(
    billingActions.setUpRefill,
    "Auto-refill couldn't be changed",
  );
  const openForm = () => {
    form.mutate({});
  };
  const turnOff = useMutation({
    mutationFn: async (version: number) => {
      try {
        return await settings.run(
          billingActions.turnOffRefill,
          { version },
          { requestId: newRequestId() },
        );
      } catch (error) {
        // The switch shows what is stored, also when the answer was lost.
        const stored = (await refill.refetch()).data;
        if (stored?.configuration?.enabled === false) return stored;
        throw error;
      }
    },
    onSuccess: async (saved) => {
      // A read that started earlier must not bring the old settings back.
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, saved);
      notice.done("Auto-refill is off.");
    },
    onError: (error) => {
      notice.failed("Auto-refill couldn't be turned off", error);
    },
  });

  const reason =
    configuration === null
      ? null
      : configuration.turnedOffBy !== null
        ? turnedOffMessages[configuration.turnedOffBy]
        : blocked !== null && on
          ? "Auto-refill waits until the credit this Team owes is paid."
          : null;
  const actions =
    !owner || refill.data === undefined ? null : configuration === null ? (
      <Button
        size="xs"
        variant="outline"
        disabled={locked}
        loading={form.isPending}
        onClick={openForm}
      >
        Set up auto-refill
      </Button>
    ) : (
      <Switch
        aria-label="Enable auto-refill"
        checked={on && !turnOff.isPending}
        disabled={locked || turnOff.isPending || form.isPending}
        onCheckedChange={(enabled) => {
          if (enabled) openForm();
          else turnOff.mutate(configuration.version);
        }}
      />
    );
  return (
    <BillingCard title="Auto-refill" actions={actions}>
      {refill.isPending ? <p role="status">Loading auto-refill…</p> : null}
      {refill.isError ? (
        <>
          <FieldError>
            {failureMessage("Auto-refill settings couldn't load", refill.error)}
          </FieldError>
          <Button
            size="xs"
            variant="outline"
            onClick={() => void refill.refetch()}
          >
            Retry auto-refill
          </Button>
        </>
      ) : null}
      {refill.data === undefined ? null : (
        <>
          {attempt === null ? null : <LatestRefill attempt={attempt} />}
          {reason === null ? null : <p>{reason}</p>}
          <p>
            {locked ? blocked : on ? refillExplanation : refillOffer}
            {owner ? null : " The Team owner manages auto-refill."}
          </p>
          {on ? (
            <DataList density="compact" aria-label="Auto-refill amounts">
              <BillingRow label="Refill below">
                {exactMoney(configuration.thresholdUsd)}
              </BillingRow>
              <BillingRow label="Refill amount">
                {exactMoney(configuration.amountUsd)}
              </BillingRow>
            </DataList>
          ) : null}
        </>
      )}
      {owner && (paymentMethodAvailable || on) ? (
        <div className="billing-payment">
          {paymentMethodAvailable ? (
            <PaymentMethod
              label={invoices ? "Invoices and payment method" : undefined}
            />
          ) : null}
          {on ? (
            <Button
              size="xs"
              variant="outline"
              loading={form.isPending}
              onClick={openForm}
            >
              Change amounts
            </Button>
          ) : null}
        </div>
      ) : null}
    </BillingCard>
  );
}
