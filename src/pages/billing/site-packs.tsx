import { billingActions } from "@fungi.computer/agar/settings/billing";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { FieldError } from "@fungi.computer/caps/components/field";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type * as z from "zod";
import { useSettings } from "../../settings.js";
import { notice } from "../shared/notice.js";
import { newRequestId } from "../shared/request-id.js";
import { BillingCard, BillingRow } from "./billing-card.js";
import { units, usdOf } from "./money.js";
import { billingKey } from "./queries.js";
import { useBillingQuestion } from "./use-billing-question.js";

type SitePacks = z.output<typeof billingActions.sitePacks.output>;
type Pack = SitePacks["packs"][number];
type Offer = SitePacks["offers"][number];

const day = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "long",
});

/** "20 Sites, $10 a month", as the approval card and the Hub's window say it. */
const packName = ({
  sites,
  monthlyUsd,
}: Pick<Offer, "sites" | "monthlyUsd">): string =>
  `${String(sites)} Sites, $${usdOf(units(monthlyUsd)).replace(/\.00$/u, "")} a month`;

/** How much room is used; past the limit, what that means and the way out. */
function roomLine(
  { used, limit, included, fromPacks, ownDomains }: SitePacks,
  pro: boolean,
): string {
  if (used > limit)
    return `${String(used)} Sites online. Your plan includes ${String(included)}${fromPacks > 0 ? ` and your packs ${String(fromPacks)}` : ""}, so you can't add new ones until you get ${pro ? "a pack" : "a plan or a pack"}.`;
  const parts = [`${String(included)} with your plan`];
  if (fromPacks > 0) parts.push(`${String(fromPacks)} from packs`);
  if (ownDomains > 0) parts.push(`${String(ownDomains)} with own domains`);
  return `${String(used)} of ${String(limit)} Sites used${parts.length > 1 ? `: ${parts.join(", ")}` : ""}.`;
}

/** The amount to add is on this page, in the Credit card; focus scrolls to it. */
function openTopUp(): void {
  document.querySelector<HTMLInputElement>(".billing-top-up input")?.focus();
}

function OfferRow({
  offer,
  affordable,
}: {
  offer: Offer;
  affordable: boolean;
}) {
  const name = packName(offer);
  const buy = useBillingQuestion(
    billingActions.buySitePack,
    "The Site pack couldn't be bought",
    `Bought ${name}.`,
  );
  return (
    <BillingRow label={name}>
      {affordable ? (
        <Button
          size="xs"
          variant="outline"
          aria-label={`Buy ${name}`}
          loading={buy.isPending}
          onClick={() => {
            buy.mutate({ offerId: offer.id });
          }}
        >
          Buy
        </Button>
      ) : (
        <Button
          size="xs"
          variant="outline"
          aria-label={`Add credit for ${name}`}
          onClick={openTopUp}
        >
          Add credit
        </Button>
      )}
    </BillingRow>
  );
}

function PackRow({ pack, owner }: { pack: Pack; owner: boolean }) {
  const settings = useSettings();
  const cache = useQueryClient();
  const undo = useBillingQuestion(
    billingActions.undoSitePack,
    "The Site pack couldn't be returned",
    "Site pack returned. The credit goes back to where it came from. Monthly credit that has already expired doesn't come back.",
  );
  const renew = useMutation({
    mutationFn: (renews: boolean) =>
      settings.run(
        billingActions.renewSitePack,
        { id: pack.id, renews },
        { requestId: newRequestId() },
      ),
    onError: (error) => {
      notice.failed("The Site pack couldn't be changed", error);
    },
    // Also after a lost answer: the row shows what is stored.
    onSettled: () =>
      cache.invalidateQueries({ queryKey: billingKey("site-packs") }),
  });
  const action = pack.renews ? "Turn off" : "Keep it";
  return (
    <BillingRow
      data-testid="billing-site-pack"
      label={
        <>
          {packName(pack)}
          <span className="billing-quiet">
            {" · "}
            {pack.renews ? "renews" : "ends"} {day.format(pack.paidUntil)}
          </span>
          {pack.returning === true ? (
            <span className="billing-quiet">
              {" · "}Return pending; renewal is paused.
            </span>
          ) : null}
        </>
      }
    >
      {owner ? (
        <>
          {pack.undoAvailable === true || pack.returning === true ? (
            <>
              <span className="billing-quiet">
                You can return a Site pack within 14 days of paying for its
                latest month, once per pack, as long as your Sites still fit
                without it. The credit goes back to where it came from. Monthly
                credit that has already expired doesn't come back.
              </span>
              <Button
                size="xs"
                variant="outline"
                aria-label={`${pack.returning ? "Finish return" : "Return this pack"}: ${packName(pack)}`}
                loading={undo.isPending}
                disabled={renew.isPending}
                onClick={() => {
                  undo.mutate({ id: pack.id });
                }}
              >
                {pack.returning ? "Finish return" : "Return this pack"}
              </Button>
            </>
          ) : null}
          <Button
            size="xs"
            variant="outline"
            aria-label={`${action}: ${packName(pack)}`}
            loading={renew.isPending}
            disabled={undo.isPending || pack.returning === true}
            onClick={() => {
              renew.mutate(!pack.renews);
            }}
          >
            {action}
          </Button>
        </>
      ) : null}
    </BillingRow>
  );
}

/** Room for more Sites: how much is used, the packs the Team has, and more. */
export function SitePacksCard({
  owner,
  pro,
  availableUsd,
}: {
  owner: boolean;
  pro: boolean;
  /** Credit that can be spent now; undefined while it is not known. */
  availableUsd: string | undefined;
}) {
  const settings = useSettings();
  const packs = useQuery({
    queryKey: billingKey("site-packs"),
    queryFn: ({ signal }) =>
      settings.run(billingActions.sitePacks, {}, { signal }),
  });
  return (
    <BillingCard title="Site packs">
      {packs.isPending ? <p role="status">Loading Site packs…</p> : null}
      {packs.isError ? (
        <>
          <FieldError>Site packs are unavailable.</FieldError>
          <Button
            size="xs"
            variant="outline"
            onClick={() => void packs.refetch()}
          >
            Retry Site packs
          </Button>
        </>
      ) : null}
      {packs.data === undefined ? null : (
        <>
          <p>{roomLine(packs.data, pro)}</p>
          {packs.data.ended.map((pack) => (
            <p key={pack.id}>
              Your pack of {pack.sites} Sites ended on{" "}
              {day.format(pack.endedAt)}, because there was not enough credit
              for another month. Your Sites stay online.
            </p>
          ))}
          {packs.data.packs.length > 0 ? (
            <DataList density="compact" aria-label="Your Site packs">
              {packs.data.packs.map((pack) => (
                <PackRow key={pack.id} pack={pack} owner={owner} />
              ))}
            </DataList>
          ) : null}
          {owner ? (
            <>
              <DataList density="compact" aria-label="More Sites">
                {packs.data.offers.map((offer) => (
                  <OfferRow
                    key={offer.id}
                    offer={offer}
                    affordable={
                      availableUsd === undefined ||
                      units(availableUsd) >= units(offer.monthlyUsd)
                    }
                  />
                ))}
              </DataList>
              <p>
                Paid from your credit now, then every month until you turn it
                off.
              </p>
            </>
          ) : (
            <p>The Team owner manages Site packs.</p>
          )}
        </>
      )}
    </BillingCard>
  );
}
