import { sellingActions } from "@fungi.computer/agar/settings/selling";
import { ActionRow } from "@fungi.computer/caps/components/action-row";
import { Badge } from "@fungi.computer/caps/components/badge";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList, DataRow } from "@fungi.computer/caps/components/data-list";
import { Status } from "@fungi.computer/caps/components/status";
import { AppIcon } from "@fungi.computer/tourtois/app-icon";
import {
  SettingsEmpty,
  SettingsGroup,
  SettingsPageHead,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import type { Navigate } from "@fungi.computer/tourtois/settings-sections";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { notice } from "../shared/notice.js";
import { MissingSteps, StepRow } from "./step-row.js";
import { SellApp } from "./sell-app.js";
import {
  sellableAppsQuery,
  dollars,
  salesKey,
  salesQuery,
  sellerCountryNote,
  statusQuery,
  type Sale,
  type SellableApp,
} from "./queries.js";

const payoutCopy = {
  not_started: {
    line: "Get paid for your Apps. Stripe handles payouts.",
    action: "Set up payouts with Stripe",
  },
  pending: { line: "Stripe setup isn't finished.", action: "Continue setup" },
  restricted: {
    line: "Stripe needs more information before you can sell.",
    action: "Update details with Stripe",
  },
  verified: { line: "Ready to sell", action: null },
};

/** Sell the Team's Apps: the overview, or one App's listing. */
export function Selling({
  appId,
  onNavigate,
}: {
  appId: string | null;
  onNavigate: Navigate;
}) {
  if (appId !== null)
    return (
      <SellApp
        key={appId}
        appId={appId}
        onSaved={() => {
          onNavigate({ category: "selling", appId: null });
        }}
      />
    );
  return (
    <Overview
      onBrowseApps={() => {
        onNavigate({ category: "apps", appKey: null, section: "fork" });
      }}
      onSelectApp={(app) => {
        onNavigate({ category: "selling", appId: app.appId });
      }}
    />
  );
}

function Overview({
  onSelectApp,
  onBrowseApps,
}: {
  onSelectApp: (app: Pick<SellableApp, "appId">) => void;
  onBrowseApps: () => void;
}) {
  const settings = useSettings();
  const cache = useQueryClient();
  const status = useQuery(statusQuery(settings));
  const apps = useQuery(sellableAppsQuery(settings));
  const sales = useInfiniteQuery(salesQuery(settings));
  const [refunding, setRefunding] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const stripe = useMutation({
    mutationFn: async (
      question:
        typeof sellingActions.setUpPayouts | typeof sellingActions.openStripe,
    ) => settings.ask(question, {}),
    onSuccess: async (answer) => {
      if (answer.outcome === "refused" || answer.outcome === "unconfirmed")
        notice.failed("Stripe could not be opened", new Error(answer.reason));
      await cache.invalidateQueries({
        queryKey: statusQuery(settings).queryKey,
      });
    },
    onError: (cause) => {
      notice.failed("Stripe could not be opened", cause);
    },
  });
  const refund = useMutation({
    mutationFn: ({ purchaseId }: Sale) =>
      settings.ask(sellingActions.refund, { purchaseId }),
    onSuccess: async (answer, { purchaseId }) => {
      if (answer.outcome === "done")
        setRefunding((current) => new Set([...current, purchaseId]));
      else if (answer.outcome === "unconfirmed")
        notice.unknown(
          "We don't know yet if the sale was refunded. Look here again in a moment.",
        );
      else if (answer.outcome === "refused")
        notice.failed("The sale wasn't refunded", new Error(answer.reason));
      await cache.invalidateQueries({ queryKey: salesKey });
    },
    onError: (cause) => {
      notice.failed("The sale wasn't refunded", cause);
    },
  });
  const payouts = status.data ? payoutCopy[status.data.payouts] : null;
  const rows = sales.data?.pages.flatMap((page) => page.sales) ?? [];
  return (
    <section className="tourtois-settings-stack" aria-label="Selling">
      <SettingsPageHead
        title="Selling"
        intro={`Sell your Team's Apps on the Bazaar.${
          status.data?.platformFeeBasisPoints == null
            ? ""
            : ` Fungi keeps ${String(status.data.platformFeeBasisPoints / 100)}%.`
        }`}
      />
      <SettingsGroup
        title="Payouts"
        note={
          status.data?.paid === true && status.data.payouts !== "verified"
            ? sellerCountryNote
            : undefined
        }
      >
        <LoadState name="Your payout status" query={status} />
        {status.data === undefined ? null : (
          <DataList density="compact" aria-label="Payout status">
            {!status.data.paid ? (
              <SettingsEmpty>
                You can list Apps for free today. Paid listings aren't available
                yet.
              </SettingsEmpty>
            ) : payouts ? (
              <SettingsRow
                title={payouts.line}
                detail="Stripe handles your bank and tax details."
                end={
                  <>
                    {payouts.action ? (
                      <Button
                        size="xs"
                        variant="primary"
                        disabled={stripe.isPending}
                        onClick={() => {
                          stripe.mutate(sellingActions.setUpPayouts);
                        }}
                      >
                        {payouts.action}
                      </Button>
                    ) : null}
                    {status.data.hasStripeAccount ? (
                      <Button
                        size="xs"
                        variant="outline"
                        aria-label="Open Stripe dashboard"
                        disabled={stripe.isPending}
                        onClick={() => {
                          stripe.mutate(sellingActions.openStripe);
                        }}
                      >
                        Open Stripe dashboard ↗
                      </Button>
                    ) : null}
                  </>
                }
              />
            ) : null}
          </DataList>
        )}
      </SettingsGroup>
      <SettingsGroup title="Your Apps">
        <LoadState name="Your Apps" query={apps} />
        <MissingSteps
          unavailable={apps.data?.unavailable}
          onRetry={() => void apps.refetch()}
        />
        {apps.data === undefined ? null : (
          <DataList density="compact" aria-label="Your sellable Apps">
            {apps.data.steps.map((step) => {
              const sellable = apps.data.apps.find(
                ({ appId }) => appId === step.appId,
              );
              return (
                <StepRow
                  key={step.appId}
                  app={step}
                  listing={
                    sellable?.listing ? (
                      <ListingState listing={sellable.listing} />
                    ) : undefined
                  }
                  onOpenListing={
                    sellable === undefined
                      ? undefined
                      : () => {
                          onSelectApp(sellable);
                        }
                  }
                />
              );
            })}
            {apps.data.apps.length === 0 &&
            apps.data.steps.length === 0 &&
            apps.data.unavailable === undefined ? (
              <SettingsEmpty
                action={
                  <Button variant="outline" size="xs" onClick={onBrowseApps}>
                    Copy an App
                  </Button>
                }
              >
                No Apps of your own yet. Copy one, make it yours and publish it.
                Then list it here.
              </SettingsEmpty>
            ) : (
              apps.data.apps.map((app) =>
                apps.data.steps.some(
                  (step) => step.appId === app.appId,
                ) ? null : app.listing?.status === "unlisted" &&
                  !app.listing.removedByModeration ? (
                  <SettingsRow
                    key={app.appId}
                    icon={<AppIcon roles={app.roles} icon={app.icon} />}
                    title={app.name}
                    detail="Taken off the Bazaar"
                    end={
                      <Button
                        size="xs"
                        variant="outline"
                        aria-label={`Put ${app.name} back`}
                        onClick={() => {
                          onSelectApp(app);
                        }}
                      >
                        Put back
                      </Button>
                    }
                  />
                ) : (
                  <DataRow key={app.appId} className="p-0">
                    <ActionRow
                      density="compact"
                      label={app.name}
                      icon={<AppIcon roles={app.roles} icon={app.icon} />}
                      description={
                        !app.online ? (
                          "No public address"
                        ) : app.listing &&
                          app.listing.releaseId !== app.releaseId ? (
                          <Status
                            glyph="dot"
                            tone="info"
                            size="compact"
                            label="Update"
                          />
                        ) : (
                          app.stableRoute
                        )
                      }
                      trailing={<ListingState listing={app.listing} />}
                      onClick={() => {
                        onSelectApp(app);
                      }}
                    />
                  </DataRow>
                ),
              )
            )}
          </DataList>
        )}
      </SettingsGroup>
      <SettingsGroup
        title="Sales"
        note="Dates show when checkout started. Buyers' details stay private."
      >
        <LoadState name="Your sales" query={sales} />
        {sales.data === undefined ? null : (
          <DataList density="compact" aria-label="Seller sales">
            {rows.length === 0 ? (
              <SettingsEmpty>No sales yet.</SettingsEmpty>
            ) : (
              rows.map((sale) => (
                <SaleRow
                  key={sale.purchaseId}
                  sale={sale}
                  refunding={refunding.has(sale.purchaseId)}
                  busy={refund.isPending}
                  onRefund={() => {
                    refund.mutate(sale);
                  }}
                />
              ))
            )}
          </DataList>
        )}
        {sales.hasNextPage ? (
          <Button
            size="xs"
            variant="ghost"
            loading={sales.isFetchingNextPage}
            onClick={() => {
              void sales.fetchNextPage();
            }}
          >
            More sales
          </Button>
        ) : null}
      </SettingsGroup>
    </section>
  );
}

/** What an App costs and sold, or why nobody can get it. */
function ListingState({ listing }: Pick<SellableApp, "listing">) {
  if (listing === null) return <small>Not listed</small>;
  if (listing.status === "unlisted")
    return (
      <small>
        {listing.removedByModeration ? "Taken off by Fungi" : "Taken off"}
      </small>
    );
  const { price, salesCount } = listing;
  return (
    <span className="inline-flex items-center gap-xs whitespace-nowrap">
      <Badge size="sm" tone="success" variant="quiet">
        {price.kind === "free"
          ? "Free"
          : `${dollars(price.amountMinor)}${price.kind === "monthly" ? "/mo" : ""}`}
      </Badge>
      <small>
        {salesCount} {salesCount === 1 ? "sale" : "sales"}
      </small>
    </span>
  );
}

function SaleRow({
  sale,
  refunding,
  busy,
  onRefund,
}: {
  sale: Sale;
  /** Asked for, and not yet confirmed by Stripe. */
  refunding: boolean;
  busy: boolean;
  onRefund: () => void;
}) {
  return (
    <SettingsRow
      title={sale.listingName}
      detail={`${dollars(sale.amountMinor)}. You get ${dollars(sale.amountMinor - sale.platformFeeMinor)}`}
      end={
        <>
          <time
            className="tourtois-settings-row-date"
            dateTime={new Date(sale.at).toISOString()}
          >
            {new Date(sale.at).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              timeZone: "UTC",
            })}
          </time>
          <span className="tourtois-settings-row-status">
            <Badge
              size="sm"
              variant="quiet"
              tone={sale.status === "refunded" ? "neutral" : "success"}
            >
              {sale.status === "refunded"
                ? "Refunded"
                : refunding
                  ? "Refunding…"
                  : "Paid"}
            </Badge>
          </span>
          <span className="tourtois-settings-row-action">
            {sale.status === "paid" && !refunding ? (
              <Button
                variant="outline"
                size="xs"
                aria-label={`Refund ${sale.listingName}`}
                disabled={busy}
                onClick={onRefund}
              >
                Refund
              </Button>
            ) : null}
          </span>
        </>
      }
    />
  );
}
