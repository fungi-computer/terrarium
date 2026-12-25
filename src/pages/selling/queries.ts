import { sellingActions } from "@fungi.computer/agar/settings/selling";
import {
  infiniteQueryOptions,
  queryOptions,
  type InfiniteData,
} from "@tanstack/react-query";
import type * as z from "zod";
import type { Settings } from "../../settings.js";

type Run = Pick<Settings, "run">;
export type SellableApp = z.output<
  typeof sellingActions.apps.output
>["apps"][number];
export type Sale = z.output<
  typeof sellingActions.sales.output
>["sales"][number];

/** `createSellerAccount` in Billing makes accounts for this country only. */
export const sellerCountryNote =
  "For now, only sellers in the United States can get paid.";

export const statusQuery = (settings: Run) =>
  queryOptions({
    queryKey: ["settings", "selling", "status"],
    queryFn: ({ signal }) =>
      settings.run(sellingActions.status, {}, { signal }),
    retry: false,
    // Payouts are set up in another tab: look again when the person is back.
    refetchOnWindowFocus: "always",
  });

export type SellingStep = z.output<
  typeof sellingActions.apps.output
>["steps"][number];

export const sellableAppsQuery = (settings: Run) =>
  queryOptions({
    queryKey: ["settings", "selling", "apps"],
    queryFn: ({ signal }) => settings.run(sellingActions.apps, {}, { signal }),
    retry: false,
  });

/** Whether one App is in the Bazaar; an admin may read this, not the sales. */
export const offerQuery = (settings: Run, appId: string) =>
  queryOptions({
    queryKey: ["settings", "selling", "offer", appId],
    queryFn: ({ signal }) =>
      settings.run(sellingActions.offer, { appId }, { signal }),
    retry: false,
  });

export const salesKey = ["settings", "selling", "sales"] as const;
export const salesQuery = (settings: Run) =>
  infiniteQueryOptions<
    z.output<typeof sellingActions.sales.output>,
    Error,
    InfiniteData<z.output<typeof sellingActions.sales.output>>,
    typeof salesKey,
    string | null
  >({
    queryKey: salesKey,
    initialPageParam: null,
    queryFn: ({ pageParam, signal }) =>
      settings.run(sellingActions.sales, { cursor: pageParam }, { signal }),
    getNextPageParam: (page) => page.next ?? undefined,
    retry: false,
  });

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
/** An amount in cents, as people read it. */
export const dollars = (cents: number) => currency.format(cents / 100);
