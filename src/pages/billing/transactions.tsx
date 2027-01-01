import { billingActions } from "@fungi.computer/agar/settings/billing";
import { Button } from "@fungi.computer/caps/components/button";
import { FieldError } from "@fungi.computer/caps/components/field";
import {
  Popover,
  PopoverAnchor,
} from "@fungi.computer/caps/components/popover";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import type * as z from "zod";
import { useSettings } from "../../settings.js";
import { BillingCard } from "./billing-card.js";
import { grantNames, useGrants } from "./credit-rows.js";
import { centsMoney, units, usdOf } from "./money.js";
import { billingKey } from "./queries.js";

type Transaction = z.output<typeof billingActions.transactions.output>[
  "transactions" | "sitePackReturns"][number];

/** A line of the table; one of usage names everything known of its day. */
type Line = Omit<Transaction, "used"> & Readonly<{ used: readonly string[] }>;

/** How a line reads: what it is, and whether it adds credit. */
const transactionKinds = {
  credit_purchase: { label: "Credit purchase", sign: "+" },
  promotional_credit: { label: "Invite credit", sign: "+" },
  included_credit: { label: "Included credit", sign: "+" },
  metered_usage: { label: "Usage", sign: "−" },
  site_pack: { label: "Site pack", sign: "−" },
  site_pack_return: { label: "Site pack returned", sign: "+" },
  site_domain: { label: "Own domain", sign: "−" },
  credit_refund: { label: "Refund", sign: "−" },
  credit_disputed: { label: "On hold", sign: "−" },
  credit_dispute_lost: { label: "Dispute lost", sign: "−" },
} as const satisfies Record<
  Transaction["kind"],
  { label: string; sign: string }
>;

type Grants = readonly Readonly<{
  id: string;
  source: keyof typeof grantNames;
}>[];

/**
 * Whose included credit a line added. Billing lists every grant but what paid
 * seats bring, so one it doesn't list is the plan's.
 */
function includedName(id: string, grants: Grants | undefined): string {
  if (grants === undefined) return transactionKinds.included_credit.label;
  const grant = grants.find((grant) => id === `included:${grant.id}`);
  return grant === undefined ? "Plan credit" : grantNames[grant.source];
}

/** What it is and, where known, what it went to, the first two by name. */
function TransactionType({
  id,
  kind,
  used,
  grants,
}: Pick<Line, "id" | "kind" | "used"> & { grants: Grants | undefined }) {
  const label =
    kind === "included_credit"
      ? includedName(id, grants)
      : transactionKinds[kind].label;
  if (used.length === 0) return label;
  const rest = used.length - 2;
  const names = used.slice(0, 2).join(", ");
  return (
    <span title={used.join(", ")}>
      {label} · {rest > 0 ? `${names} and ${String(rest)} more` : names}
    </span>
  );
}

/** The day; the year only when it is another one, the full time on hover. */
function TransactionDate({ transaction }: { transaction: Line }) {
  const date = new Date(transaction.at);
  const usage = transaction.kind === "metered_usage";
  const timeZone = usage ? "UTC" : undefined;
  const thisYear = date.getFullYear() === new Date().getFullYear();
  return (
    <time
      dateTime={date.toISOString()}
      title={
        usage
          ? date.toLocaleDateString(undefined, { timeZone })
          : date.toLocaleString(undefined)
      }
    >
      {date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        timeZone,
        year: thisYear ? undefined : "numeric",
      })}
    </time>
  );
}

/** An amount in cents; one with finer precision opens to its exact figure. */
function TransactionAmount({ transaction }: { transaction: Line }) {
  const [open, setOpen] = useState(false);
  const { sign } = transactionKinds[transaction.kind];
  const shown = `${sign}${centsMoney(transaction.usd)}`;
  if (units(transaction.usd) % units("0.01") === 0n) return shown;
  const exact = `Exact amount: ${sign}$${transaction.usd}`;
  return (
    <PopoverAnchor className="billing-exact">
      <Button
        variant="ghost"
        size="xs"
        title={exact}
        aria-label={`${shown}; show exact amount`}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
        onBlur={() => {
          setOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
      >
        {shown}
      </Button>
      <Popover open={open} side="top" aria-label="Exact amount">
        {exact}
      </Popover>
    </PopoverAnchor>
  );
}

/** One line for each UTC day of usage, exact to the last digit. */
export function dailyUsage(
  transactions: readonly Transaction[],
): readonly Line[] {
  const rows: Line[] = [];
  const days = new Map<string, number>();
  for (const transaction of transactions) {
    const used = transaction.used === null ? [] : [transaction.used];
    if (transaction.kind !== "metered_usage") {
      rows.push({ ...transaction, used });
      continue;
    }
    const day = new Date(transaction.at).toISOString().slice(0, 10);
    const index = days.get(day);
    const row = index === undefined ? undefined : rows[index];
    if (index === undefined || row === undefined) {
      days.set(day, rows.length);
      rows.push({ ...transaction, id: `usage:${day}`, used });
    } else
      rows[index] = {
        ...row,
        usd: usdOf(units(row.usd) + units(transaction.usd)),
        used: [...new Set([...row.used, ...used])],
      };
  }
  return rows;
}

export function TransactionsCard() {
  const settings = useSettings();
  const history = useInfiniteQuery({
    queryKey: billingKey("transactions"),
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) =>
      settings.run(
        billingActions.transactions,
        pageParam === "" ? {} : { cursor: pageParam },
        { signal },
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const grants = useGrants().data?.grants;
  const transactions = dailyUsage(
    history.data?.pages.flatMap((page) =>
      [...page.transactions, ...page.sitePackReturns].sort(
        (left, right) => right.at - left.at,
      ),
    ) ?? [],
  );
  return (
    <BillingCard title="Transactions">
      {history.isPending ? <p role="status">Loading transactions…</p> : null}
      {history.isError ? (
        <>
          <FieldError>Billing history is unavailable.</FieldError>
          <Button
            size="xs"
            variant="outline"
            onClick={() => void history.refetch()}
          >
            Retry transaction history
          </Button>
        </>
      ) : null}
      {history.isSuccess && transactions.length === 0 ? (
        <p className="billing-quiet">
          No transactions yet. Credit purchases and usage will appear here.
        </p>
      ) : null}
      {transactions.length > 0 ? (
        <table className="table billing-table" aria-label="Transactions">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Type</th>
              <th scope="col" className="text-end">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((transaction) => (
              <tr key={transaction.id}>
                <td>
                  <TransactionDate transaction={transaction} />
                </td>
                <td>
                  <TransactionType
                    id={transaction.id}
                    grants={grants}
                    kind={transaction.kind}
                    used={transaction.used}
                  />
                </td>
                <td className="text-end">
                  <TransactionAmount transaction={transaction} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {history.hasNextPage ? (
        <div className="billing-actions">
          <Button
            size="xs"
            variant="outline"
            loading={history.isFetchingNextPage}
            onClick={() => void history.fetchNextPage()}
          >
            Next page
          </Button>
        </div>
      ) : null}
    </BillingCard>
  );
}
