import { failureMessage } from "@fungi.computer/agar/errors";
import { billingActions } from "@fungi.computer/agar/settings/billing";
import { LoadingState } from "@fungi.computer/caps/blocks/loading-state";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { Field, FieldError } from "@fungi.computer/caps/components/field";
import { Input } from "@fungi.computer/caps/components/input";
import {
  InputGroup,
  InputGroupAddon,
} from "@fungi.computer/caps/components/input-group";
import { QuotaMeter } from "@fungi.computer/caps/components/quota-meter";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useId, useState } from "react";
import type * as z from "zod";
import { useSettings } from "../../settings.js";
import { failed } from "../shared/notice.js";
import { useBillingQuestion } from "./use-billing-question.js";
import { BillingCard, BillingDetails, BillingRow } from "./billing-card.js";
import { CreditRows } from "./credit-rows.js";
import {
  centsMoney,
  exactMoney,
  spentOfHeld,
  startingTopUp,
  topUpAfterReversal,
  topUpAmount,
  units,
  usdOf,
} from "./money.js";
import type { Availability, Plan } from "./plan-card.js";
import { billingKey } from "./queries.js";
import { longDay } from "./text.js";

export type Credit = z.output<typeof billingActions.credit.output>;
type Reversal = NonNullable<Credit["reversal"]>;

/** Why auto-refill cannot be turned on, or refill, now. */
export function refillBlocked(reversal: Reversal | null): string | null {
  if (reversal === null) return null;
  return units(reversal.heldUsd) > 0n
    ? "Once the bank has decided about the disputed payment, you can turn it on."
    : "Once the credit this Team owes is paid, you can turn it on.";
}

/**
 * How the available credit adds up, when more than purchased credit counts.
 * Nothing when it does not add up exactly, such as while credit is owed.
 */
export function creditSum(credit: Credit): string | null {
  const included = units(credit.included?.remainingUsd ?? "0");
  const held = units(credit.onHoldUsd);
  if (included === 0n && held === 0n) return null;
  if (
    units(credit.purchasedUsd) + included - held !==
    units(credit.availableUsd)
  )
    return null;
  return [
    `${exactMoney(credit.purchasedUsd)} purchased`,
    ...(included > 0n ? [`+ ${exactMoney(usdOf(included))} included`] : []),
    ...(held > 0n ? [`− ${exactMoney(credit.onHoldUsd)} on hold`] : []),
  ].join(" ");
}

/** What of a disputed payment the Team would get back, and what a top-up does. */
function heldOutcome(reversal: Reversal): string {
  const spent = spentOfHeld(reversal);
  if (spent === 0n)
    return "You get it back if the dispute ends in this Team’s favor. Credit you add now works right away.";
  if (units(reversal.returnsUsd) === 0n)
    return "All of it was already spent. The next top-up pays that first.";
  return `${exactMoney(usdOf(spent))} of it was already spent, and the next top-up pays that first. You get ${exactMoney(reversal.returnsUsd)} back if the dispute ends in this Team’s favor.`;
}

/** What happened to a payment, said where the credit is missing. */
function CreditReversal({ reversal }: { reversal: Reversal }) {
  return (
    <div role="status" className="grid gap-sm" data-testid="billing-reversal">
      {units(reversal.heldUsd) > 0n ? (
        <p>
          {exactMoney(reversal.heldUsd)} is on hold while the bank reviews a
          disputed payment. {heldOutcome(reversal)}
        </p>
      ) : null}
      {units(reversal.owedUsd) > 0n ? (
        <p>
          This Team owes {exactMoney(reversal.owedUsd)}: it was spent before its
          payment was taken back. The next top-up pays it first. Nothing is
          charged by itself.
        </p>
      ) : null}
    </div>
  );
}

/** When the included credit ends: all of it, or the part that ends first. */
function includedExpiry(included: NonNullable<Credit["included"]>): string {
  const day = longDay.format(included.expiresAt);
  return units(included.expiringUsd) === units(included.remainingUsd)
    ? `Expires ${day}; unused credit does not roll over.`
    : `${centsMoney(included.expiringUsd)} of it expires ${day}, the rest by ${longDay.format(included.lastExpiresAt)}. Unused credit does not roll over.`;
}

function IncludedCredit({
  included,
}: {
  included: NonNullable<Credit["included"]>;
}) {
  const left = units(included.remainingUsd);
  const granted = units(included.grantedUsd);
  return (
    <>
      <QuotaMeter
        data-testid="billing-included-credit"
        label="Included credit remaining"
        value={Number(left)}
        max={Math.max(1, Number(granted))}
        valueLabel={centsMoney(included.remainingUsd)}
        maxLabel={centsMoney(included.grantedUsd)}
        description={includedExpiry(included)}
        tone={left * 5n < granted ? "warning" : "primary"}
      />
      <p>Usage spends included credit first, then purchased credit.</p>
    </>
  );
}

/** Asks how much; the host opens Stripe, where the person pays. */
function AddCredit({
  reversal,
  minimumUsd,
}: {
  /** Already spent credit that was taken back is what a top-up pays first. */
  reversal: Reversal | null;
  minimumUsd: string;
}) {
  const noteId = useId();
  const [typed, setTyped] = useState(() => startingTopUp(reversal, minimumUsd));
  const [problem, setProblem] = useState<string>();
  const checkout = useBillingQuestion(
    billingActions.addCredit,
    "Credit couldn't be added",
  );
  const topUp = reversal
    ? topUpAfterReversal(reversal, typed, minimumUsd)
    : null;
  const submit = () => {
    const amountUsd = topUpAmount(typed);
    if (amountUsd === null)
      setProblem("Enter an amount like 25 or 25.50, with no thousands mark.");
    else if (units(amountUsd) < units(minimumUsd))
      setProblem(`Top-ups start at $${minimumUsd}.`);
    else checkout.mutate({ amountUsd });
  };
  return (
    <form
      className="billing-top-up"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Field label="Add USD credit" error={problem}>
        <InputGroup>
          <InputGroupAddon>$</InputGroupAddon>
          <Input
            className="input-sm"
            aria-label="Add USD credit"
            aria-describedby={noteId}
            invalid={problem !== undefined}
            inputMode="decimal"
            value={typed}
            disabled={checkout.isPending}
            onChange={(event) => {
              setTyped(event.currentTarget.value);
              setProblem(undefined);
            }}
          />
          <Button size="sm" type="submit" loading={checkout.isPending}>
            Continue to Stripe
          </Button>
        </InputGroup>
      </Field>
      <p id={noteId}>
        Top-ups start at ${minimumUsd}. Purchased credit never expires.
      </p>
      {topUp?.split ? (
        <p data-testid="billing-top-up-split">{topUp.split}</p>
      ) : null}
    </form>
  );
}

/**
 * Stands where the add-credit form will be while the plan, which names the
 * smallest top-up, is not there.
 */
function TopUpAmounts() {
  const settings = useSettings();
  // The page's own plan read, shared by its key.
  const plan = useQuery({
    queryKey: billingKey("plan"),
    queryFn: ({ signal }) => settings.run(billingActions.plan, {}, { signal }),
  });
  if (!plan.isError) return <p role="status">Checking credit checkout…</p>;
  return (
    <div className="flex flex-wrap items-center gap-sm">
      <FieldError>
        {failed("Top-up amounts couldn't load", plan.error)}
      </FieldError>
      <Button size="xs" variant="outline" onClick={() => void plan.refetch()}>
        Retry amounts
      </Button>
    </div>
  );
}

export function CreditCard({
  owner,
  credit,
  plan,
  availability,
}: {
  owner: boolean;
  credit: UseQueryResult<Credit>;
  plan: Plan | undefined;
  availability: UseQueryResult<Availability>;
}) {
  const data = credit.data;
  return (
    <BillingCard title="Credit">
      {credit.isPending ? (
        <LoadingState message="Loading credit…" />
      ) : data === undefined ? (
        <>
          <FieldError>
            {failureMessage("Credit couldn't load", credit.error)}
          </FieldError>
          <Button
            size="xs"
            variant="outline"
            onClick={() => void credit.refetch()}
          >
            Retry balance
          </Button>
        </>
      ) : (
        <>
          {data.reversal === null ? null : (
            <CreditReversal reversal={data.reversal} />
          )}
          {data.starterEnded !== null ? (
            <p role="status" data-testid="billing-starter-ended">
              {data.starterEnded}
            </p>
          ) : data.runOut ? (
            <p role="status" data-testid="billing-run-out">
              This Team doesn’t have enough credit left to keep going. Add
              credit to keep things growing.
            </p>
          ) : null}
          <DataList density="compact" aria-label="Credit">
            <BillingRow
              label="Purchased credit"
              data-testid="billing-purchased-credit"
            >
              <span>{exactMoney(data.purchasedUsd)}</span>
              <span className="billing-quiet"> · Never expires</span>
            </BillingRow>
          </DataList>
          {data.included === null ? null : (
            <IncludedCredit included={data.included} />
          )}
          {data.due === null ? null : (
            <p>
              {exactMoney(data.due.usd)} is due for past usage. This is not on
              hold and does not stop other work. It will be collected
              automatically when enough credit is available.
            </p>
          )}
          <CreditRows included={data.included} />
        </>
      )}
      {!owner ? (
        <p>The Team owner can add credit.</p>
      ) : // What the Team owes decides the amount the field starts with.
      availability.isPending || credit.isPending ? (
        <p role="status">Checking credit checkout…</p>
      ) : availability.data?.creditCheckout === true ? (
        plan === undefined ? (
          <TopUpAmounts />
        ) : (
          <AddCredit
            reversal={data?.reversal ?? null}
            minimumUsd={plan.pricing.minimumTopUpUsd}
          />
        )
      ) : availability.data?.creditCheckout === false ? (
        <p>Credit checkout is currently unavailable.</p>
      ) : null}
      {plan === undefined ? null : (
        <BillingDetails summary="Usage prices">
          <p>
            Models, pictures, video, voice, search and browser time each have
            their own price, and a Computer has a price an hour for its size.{" "}
            <a
              className="link"
              href="https://fungi.computer/pricing"
              target="_blank"
              rel="noreferrer"
            >
              See all prices
            </a>
            . Usage spends included credit first, then purchased credit. Your
            own model keys are never metered and never use credit.
          </p>
          <p>
            Hosted usage runs on purchased credit, invite credit or your
            plan&apos;s included credit. Model calls on your own key don&apos;t
            spend Team credit.
          </p>
        </BillingDetails>
      )}
    </BillingCard>
  );
}
