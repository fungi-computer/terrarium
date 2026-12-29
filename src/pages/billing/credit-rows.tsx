import { failureMessage } from "@fungi.computer/agar/errors";
import { billingActions } from "@fungi.computer/agar/settings/billing";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { FieldError } from "@fungi.computer/caps/components/field";
import { toast } from "@fungi.computer/caps/components/toaster";
import { WORKBENCH_NOTICES } from "@fungi.computer/tourtois/website-channels";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import type * as z from "zod";
import { useSettings } from "../../settings.js";
import { failed } from "../shared/notice.js";
import { BillingRow } from "./billing-card.js";
import { exactMoney, units, usdOf } from "./money.js";
import { billingKey } from "./queries.js";
import { longDay } from "./text.js";

type Included = z.output<typeof billingActions.credit.output>["included"];
type Grant = z.output<typeof billingActions.grants.output>["grants"][number];

const monthYear = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dayMonth = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** What a grant has left while it runs; once it has ended, what was used. */
function Figures({
  granted,
  spent,
  ended,
}: {
  granted: string;
  spent: string;
  ended: boolean;
}) {
  const left = units(granted) - units(spent);
  return (
    <>
      {exactMoney(ended ? spent : usdOf(left > 0n ? left : 0n))}
      <span className="billing-quiet">
        {ended ? " used of " : " left of "}
        {exactMoney(granted)}
      </span>
    </>
  );
}

function Label({ name, when }: { name: string; when: string | null }) {
  return (
    <>
      {name}
      {when === null ? null : (
        <>
          {" "}
          <span className="billing-quiet">· {when}</span>
        </>
      )}
    </>
  );
}

export const grantNames = {
  gift: "Gift from Fungi",
  invite: "Invite credit",
  holder: "Holder credit",
  other: "Included credit",
} as const;

export function useGrants() {
  const settings = useSettings();
  return useQuery({
    queryKey: billingKey("grants"),
    queryFn: ({ signal }) =>
      settings.run(billingActions.grants, {}, { signal }),
  });
}

/** The rows are read again whenever the total moves, so they keep adding up. */
function useReadWith(included: Included) {
  const cache = useQueryClient();
  const seen = useRef(included);
  useEffect(() => {
    if (seen.current === included) return;
    seen.current = included;
    for (const read of ["grants", "holder-credit"])
      void cache.invalidateQueries({ queryKey: billingKey(read) });
  }, [cache, included]);
}

/**
 * What the paid seats brought: the Team's included credit that none of its
 * open grants accounts for, so the open rows add up to the total.
 */
function proCredit(
  included: Included,
  grants: readonly Grant[],
  now: number,
): Readonly<{ granted: string; spent: string }> | null {
  if (included === null) return null;
  let granted = units(included.grantedUsd);
  let left = units(included.remainingUsd);
  for (const grant of grants) {
    if (grant.startsAt > now || grant.expiresAt <= now) continue;
    const unspent = units(grant.usd) - units(grant.spentUsd);
    granted -= units(grant.usd);
    left -= unspent > 0n ? unspent : 0n;
  }
  if (granted <= 0n) return null;
  return { granted: usdOf(granted), spent: usdOf(granted - left) };
}

/**
 * One row for each credit behind "Included credit remaining", and for the
 * holder months and gifts that have ended.
 */
export function CreditRows({ included }: { included: Included }) {
  const settings = useSettings();
  const holder = useQuery({
    queryKey: billingKey("holder-credit"),
    queryFn: ({ signal }) =>
      settings.run(billingActions.holderCredit, {}, { signal }),
  });
  const failure = holder.error;
  useEffect(() => {
    if (failure === null) return;
    console.error("Holder credit read failed", failure);
    toast.error(failed("Holder credit didn't load", failure), {
      id: "holder-credit",
      toasterId: WORKBENCH_NOTICES,
      closeButton: true,
    });
  }, [failure]);
  const grants = useGrants();
  useReadWith(included);
  const subscription = useQuery({
    queryKey: billingKey("subscription"),
    queryFn: ({ signal }) =>
      settings.run(billingActions.subscription, {}, { signal }),
  });
  const { months, renews } = holder.data ?? { months: [], renews: false };
  const now = Date.now();
  const all = grants.data?.grants;
  const own = new Set(months.map((month) => month.id));
  // Gifts, and whatever else is open that no holder month above shows.
  const rest = (all ?? []).filter(
    (grant) =>
      grant.source === "gift" ||
      (!own.has(grant.id) && grant.startsAt <= now && now < grant.expiresAt),
  );
  // Someone else's month is here after the Team changed owner, or for a member
  // who reads the owner's Billing. Then each says whose it is.
  // Until the months are read, the asking person's own grant is in `rest` too.
  const shared =
    holder.data !== undefined &&
    rest.some((grant) => grant.source === "holder");
  const holderName = (yours: boolean, startsAt: number) =>
    `${
      !shared
        ? grantNames.holder
        : yours
          ? "Your holder credit"
          : "Another holder’s credit"
    } · ${monthYear.format(startsAt)}`;
  const paid = all === undefined ? null : proCredit(included, all, now);
  const plan = subscription.data ?? null;
  return (
    <>
      {grants.isError ? (
        <FieldError>
          {failureMessage("Your credit couldn't be listed", grants.error)}
        </FieldError>
      ) : null}
      {months.length === 0 && rest.length === 0 && paid === null ? null : (
        <DataList
          density="compact"
          aria-label="Credit by source"
          data-testid="billing-credit-rows"
        >
          {paid === null ? null : (
            <BillingRow
              stacks
              label={
                <Label
                  name="Plan credit"
                  when={
                    plan?.status !== "active"
                      ? null
                      : `${plan.cancelAtPeriodEnd ? "Ends" : "Renews"} ${dayMonth.format(plan.currentPeriodEnd)}`
                  }
                />
              }
            >
              <Figures {...paid} ended={false} />
            </BillingRow>
          )}
          {months.map((month) => {
            const started = month.startsAt <= now;
            const ended = month.endsAt <= now;
            const verb = !started
              ? "Starts"
              : ended
                ? "Ended"
                : renews
                  ? "Renews"
                  : "Ends";
            const spent = all?.find((grant) => grant.id === month.id)?.spentUsd;
            return (
              <BillingRow
                key={month.id}
                stacks
                label={
                  <Label
                    name={holderName(true, month.startsAt)}
                    when={`${verb} ${dayMonth.format(started ? month.endsAt : month.startsAt)}`}
                  />
                }
              >
                {started && spent !== undefined ? (
                  <Figures
                    granted={month.grantedUsd}
                    spent={spent}
                    ended={ended}
                  />
                ) : (
                  <>
                    {exactMoney(month.grantedUsd)}
                    <span className="billing-quiet"> given</span>
                  </>
                )}
              </BillingRow>
            );
          })}
          {rest.map((grant) => (
            <BillingRow
              key={grant.id}
              stacks
              label={
                <Label
                  name={
                    grant.source === "gift"
                      ? `${grantNames.gift} · ${dayMonth.format(grant.givenAt)}`
                      : grant.source === "holder"
                        ? holderName(false, grant.startsAt)
                        : grantNames[grant.source]
                  }
                  when={`Use it by ${longDay.format(grant.expiresAt)}`}
                />
              }
            >
              <Figures
                granted={grant.usd}
                spent={grant.spentUsd}
                ended={grant.expiresAt <= now}
              />
            </BillingRow>
          ))}
        </DataList>
      )}
    </>
  );
}
