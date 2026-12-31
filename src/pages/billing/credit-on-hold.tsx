import type { billingActions } from "@fungi.computer/agar/settings/billing";
import type * as z from "zod";
import { BillingCard, BillingDetails } from "./billing-card.js";
import { exactMoney, units, usdOf } from "./money.js";
import { plural } from "./text.js";

type Credit = z.output<typeof billingActions.credit.output>;
type Charges = Credit["unmeasured"];

/** Hold deadlines use the person's local calendar and clock, to the minute. */
function holdReleaseTime(releaseAt: number): string {
  const release = new Date(releaseAt);
  return release.toDateString() === new Date().toDateString()
    ? `today at ${release.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`
    : release.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

/** Why some of the held credit waits for calls that ended without usage. */
function HeldCalls({ held }: { held: Charges }) {
  return (
    <p>
      {exactMoney(held.usd)} of that is on hold for{" "}
      {held.calls === 1
        ? "a model call"
        : `${held.calls.toLocaleString()} model calls`}{" "}
      that ended before we got the usage. We are checking what was used. The
      hold ends by itself within 25 minutes; a charge that we find later is made
      once, for no more than was used.
    </p>
  );
}

/**
 * Credit that is not spendable yet: each amount, what it waits for, and why.
 * Checked calls are part of the total, never on top of it.
 */
export function CreditOnHoldCard({ credit }: { credit: Credit }) {
  const checking = credit.unmeasured;
  const video = credit.videoHold;
  const unfinished =
    units(credit.onHoldUsd) - units(checking.usd) - units(video?.usd ?? "0");
  const rows = [
    {
      usd: usdOf(unfinished > 0n ? unfinished : 0n),
      what: "Unfinished usage",
      status: "Waiting for final cost",
    },
    {
      usd: checking.usd,
      what: plural(checking.calls, "model call"),
      status: "Checking usage",
    },
    {
      usd: video?.usd ?? "0",
      what: plural(video?.calls ?? 0, "video"),
      status: "Checking the charge",
    },
  ].filter((row) => units(row.usd) > 0n);
  return (
    <BillingCard
      title="Credit on hold"
      actions={
        <span data-testid="billing-held-credit">
          {exactMoney(credit.onHoldUsd)}
        </span>
      }
    >
      <table className="table billing-table" aria-label="Credit on hold">
        <thead>
          <tr>
            <th scope="col">Amount</th>
            <th scope="col">What for</th>
            <th scope="col" className="text-end">
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.status}>
              <td>{exactMoney(row.usd)}</td>
              <td>{row.what}</td>
              <td className="billing-quiet text-end">{row.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Only unused credit becomes available once its cost is resolved. An
        answer you stop is still finished by the model and charged in full.
      </p>
      {video === null ? null : (
        <p role="status" data-testid="billing-video-hold">
          {exactMoney(video.usd)} is held while we check the supplier’s charge
          for{" "}
          {video.calls === 1
            ? "an unfinished video"
            : `${video.calls.toLocaleString()} unfinished videos`}
          . This credit will be released automatically, at the latest{" "}
          <time dateTime={new Date(video.releaseAt).toISOString()}>
            {holdReleaseTime(video.releaseAt)}
          </time>
          . Videos that fail without a stop are free. Stopped videos are charged
          only for verified usage at their original price.
        </p>
      )}
      {checking.calls > 0 ? (
        <BillingDetails summary="Why credit is on hold">
          <HeldCalls held={checking} />
        </BillingDetails>
      ) : null}
    </BillingCard>
  );
}
