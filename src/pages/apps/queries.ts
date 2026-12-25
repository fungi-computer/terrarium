import { appPermissionActions } from "@fungi.computer/nacre/app-permissions/settings-actions";
import { queryOptions, useQuery } from "@tanstack/react-query";
import type { SettingsClient } from "@fungi.computer/agar/settings";
import { useSettings } from "../../settings.js";

/** Every App with its permission facts; several pages share this read. */
export const appsQuery = (settings: SettingsClient) =>
  queryOptions({
    queryKey: ["settings", "apps", "list"],
    queryFn: ({ signal }) =>
      settings.run(appPermissionActions.list, {}, { signal }),
  });

/** Every removed App; read again while a payment is still being stopped. */
export const removedAppsQuery = (settings: SettingsClient) =>
  queryOptions({
    queryKey: ["settings", "apps", "removed"],
    queryFn: ({ signal }) =>
      settings.run(appPermissionActions.listRemoved, {}, { signal }),
    refetchInterval: ({ state }) =>
      state.data?.apps.some((app) => app.stoppingPayment) === true
        ? 15_000
        : false,
  });

/** The copies the Team has made. */
export const copiesQuery = (settings: SettingsClient) =>
  queryOptions({
    queryKey: ["settings", "apps", "copies"],
    queryFn: ({ signal }) =>
      settings.run(appPermissionActions.copies, {}, { signal }),
  });

/** The Apps whose maker shares the source with this person. */
export const forkableAppsQuery = (settings: SettingsClient) =>
  queryOptions({
    queryKey: ["settings", "apps", "forkable"],
    queryFn: ({ signal }) =>
      settings.run(appPermissionActions.forkable, {}, { signal }),
  });

/**
 * The App ids a fork can be made of; no data until the host has said, and on a
 * host that makes no forks.
 */
export function useForkableApps(wanted: boolean) {
  const settings = useSettings();
  return useQuery({
    ...forkableAppsQuery(settings),
    enabled:
      wanted &&
      settings.offers(appPermissionActions.fork) &&
      settings.offers(appPermissionActions.forkable),
  });
}
