import type { AppRoot } from "@fungi.computer/agar";
import type { AppMountState } from "@fungi.computer/agar-browser/react";
import { failureMessage } from "@fungi.computer/agar/errors";
import { useHostNavigation, useStore } from "@fungi.computer/agar/react";
import { avatarActions } from "@fungi.computer/agar/settings/avatar";
import { billingActions } from "@fungi.computer/agar/settings/billing";
import { computersActions } from "@fungi.computer/agar/settings/computers";
import { teamActions } from "@fungi.computer/agar/settings/team";
import { EmptyState } from "@fungi.computer/caps/blocks/empty-state";
import { LoadingState } from "@fungi.computer/caps/blocks/loading-state";
import { Button } from "@fungi.computer/caps/components/button";
import { Toaster } from "@fungi.computer/caps/components/toaster";
import { channelsActions } from "@fungi.computer/agar/settings/channels";
import { sitesActions } from "@fungi.computer/agar/settings/sites";
import { appPermissionActions } from "@fungi.computer/nacre/app-permissions/settings-actions";
import { desktopActions } from "@fungi.computer/nacre/workbench-settings-actions";
import { connectionsActions } from "@fungi.computer/agar/settings/connections";
import { defaultsActions } from "@fungi.computer/agar/settings/defaults";
import { keysActions } from "@fungi.computer/agar/settings/keys";
import { sellingActions } from "@fungi.computer/agar/settings/selling";
import { vaultActions } from "@fungi.computer/agar/settings/vault";
import {
  SettingsPages,
  type SettingsHeader,
  type SettingsPagesHandle,
} from "@fungi.computer/tourtois/settings-pages";
import {
  requestedSettingsPage,
  type SettingsLocation,
} from "@fungi.computer/tourtois/settings-routes";
import {
  offeredSettings,
  type SettingsSectionPorts,
} from "@fungi.computer/tourtois/settings-sections";
import { WORKBENCH_NOTICES } from "@fungi.computer/tourtois/website-channels";
import { useQuery } from "@tanstack/react-query";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { firstPage, offeredPage } from "./first-page.js";
import { AppAdvanced, ForkableState } from "./pages/apps/app-advanced.js";
import { AppPermissions } from "./pages/apps/app-permissions.js";
import { appsQuery, useForkableApps } from "./pages/apps/queries.js";
import { RemovedAppList } from "./pages/apps/removed-apps.js";
import { AvatarPage } from "./pages/avatar/avatar-page.js";
import { BillingPage } from "./pages/billing/billing-page.js";
import { ComputersPage } from "./pages/computers/computers-page.js";
import { connectionsPort } from "./pages/connections/connections-port.js";
import { DefaultApps } from "./pages/defaults/default-apps.js";
import { ApiKeys } from "./pages/keys/api-keys.js";
import { Selling } from "./pages/selling/selling.js";
import { ModelKeys } from "./pages/vault/model-keys.js";
import { TeamPage } from "./pages/team/team-page.js";
import { ChannelsPage } from "./pages/channels/channels-page.js";
import { SitesPage } from "./pages/sites/sites-page.js";
import {
  settingsClientOf,
  SettingsProvider,
  useSettings,
  useSettingsDescription,
  type Settings,
} from "./settings.js";

/** The pages with a way to Billing. */
const withBilling = (open: (page: SettingsLocation) => void) => {
  const onBilling = () => {
    open({ category: "billing" });
  };
  return {
    computers: () => <ComputersPage onBilling={onBilling} />,
    team: () => <TeamPage onBilling={onBilling} />,
  };
};

/** Each page appears when the host offers what it reads. */
function portsOf(
  settings: Settings,
  { computers, team }: ReturnType<typeof withBilling>,
): SettingsSectionPorts {
  const { identity, offers } = settings;
  return {
    identity,
    ...(offers(avatarActions.read) && { avatar: AvatarPage }),
    ...(offers(computersActions.list) && { computers }),
    ...(offers(teamActions.details) && { team }),
    ...(offers(billingActions.credit) && { billing: BillingPage }),
    ...(offers(appPermissionActions.read) && {
      appPermissions: AppPermissions,
      appAdvanced: AppAdvanced,
    }),
    ...(offers(appPermissionActions.listRemoved) && {
      removedApps: RemovedAppList,
    }),
    ...(offers(channelsActions.list) && { channels: ChannelsPage }),
    ...(offers(sitesActions.list) && { sites: SitesPage }),
    ...(offers(connectionsActions.list) && {
      connections: connectionsPort(settings),
    }),
    ...(offers(vaultActions.read) && { vault: ModelKeys }),
    ...(offers(keysActions.list) && { keysPage: ApiKeys }),
    ...(offers(defaultsActions.list) && { defaults: DefaultApps }),
    ...(offers(sellingActions.status) && { selling: Selling }),
  };
}

export function SettingsApp({ state }: { state: AppMountState }) {
  if (state.status === "live") return <Connected app={state.app} />;
  if (state.status === "connecting")
    return <LoadingState message="Loading Settings…" />;
  if (state.status === "not-hosted") return null;
  if (state.status === "ended")
    return (
      <Notice
        title="Settings lost its connection"
        description="Close this window and open Settings again."
      />
    );
  return (
    <Notice
      title="Settings open from your desktop"
      description="Open them there to change your Apps, keys and more."
    />
  );
}

/** A message in place of the pages, in the middle of the window. */
const Notice = (words: Omit<ComponentProps<typeof EmptyState>, "variant">) => (
  <main className="grid h-full place-items-center p-4">
    <EmptyState variant="quiet" {...words} />
  </main>
);

function Connected({ app }: { app: AppRoot }) {
  const client = useMemo(() => settingsClientOf(app), [app]);
  const description = useSettingsDescription(client);
  if (description.isPending)
    return <LoadingState message="Loading Settings…" />;
  if (description.isError)
    return (
      <Notice
        title="Settings didn't load"
        description={failureMessage(
          "Settings couldn't be read",
          description.error,
        )}
        actions={
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void description.refetch();
            }}
          >
            Try again
          </Button>
        }
      />
    );
  return (
    <SettingsProvider client={client} description={description.data}>
      <Pages app={app} />
      <Toaster id={WORKBENCH_NOTICES} position="bottom-center" closeButton />
    </SettingsProvider>
  );
}

function Pages({ app }: { app: AppRoot }) {
  const settings = useSettings();
  const request = useStore(app.context)?.openRequest ?? null;
  const [location, setLocation] = useState<SettingsLocation>(
    () => requestedSettingsPage(request) ?? firstPage,
  );
  // Each request is one visit; a later one takes the open window to its page.
  const [visited, setVisited] = useState(request?.requestId);
  // Another App can bring the person here, so the click that did never lands
  // on a widget's own button.
  const [consentReadyAt, setConsentReadyAt] = useState(() => Date.now() + 500);
  if (request !== null && request.requestId !== visited) {
    setVisited(request.requestId);
    setConsentReadyAt(Date.now() + 500);
    setLocation(requestedSettingsPage(request) ?? location);
  }
  const [header, setHeader] = useState<SettingsHeader>({
    title: undefined,
    back: undefined,
  });
  const shown = useRef<SettingsPagesHandle>(null);
  useHostNavigation(app.window.navigation, {
    canGoBack: header.back !== undefined,
    canGoForward: false,
    title: header.title,
    onBack: () => shown.current?.goBack() ?? false,
    onForward: () => false,
  });
  // Unsaved changes keep the window open until the person decides.
  useEffect(
    () => app.window.onBeforeClose(() => shown.current?.requestClose() ?? true),
    [app],
  );
  const apps = useQuery(appsQuery(settings));
  const forkable = useForkableApps(
    location.category === "apps" && location.section === "fork",
  );
  const desktopSettings = useMemo(
    () => desktopSettingsOf(settings),
    [settings],
  );
  // Made once, so a new Team name leaves the open page as it is.
  const [pages] = useState(() => withBilling(setLocation));
  const ports = useMemo(() => portsOf(settings, pages), [settings, pages]);
  const sections = offeredSettings(undefined, ports);
  return (
    <div className="tourtois-settings-surface">
      <SettingsPages
        ref={shown}
        location={offeredPage(location, sections)}
        sections={sections}
        onNavigate={(next) => {
          if (next !== null) setLocation(next);
        }}
        apps={apps.data?.apps ?? []}
        needsUpdate={apps.data?.needsUpdate}
        forkableAppIds={forkable.data?.appIds}
        forkableState={<ForkableState query={forkable} />}
        appCount={
          apps.data === undefined
            ? null
            : apps.data.apps.length + (apps.data.needsUpdate?.length ?? 0)
        }
        onAccepted={async () => {
          await apps.refetch({ throwOnError: true });
        }}
        desktopSettings={desktopSettings}
        desktopConsentReadyAt={consentReadyAt}
        onHeader={setHeader}
        ports={ports}
      />
    </div>
  );
}

/** The desktop's own widgets, asked for by name like every other setting. */
const desktopSettingsOf = ({
  run,
}: Settings): ComponentProps<typeof SettingsPages>["desktopSettings"] => ({
  readGill: async (input) =>
    (await run(desktopActions.readWidget, input)).sizes,
  addGill: async (input) => {
    await run(desktopActions.addWidget, input);
  },
  removeGill: async (input) => {
    await run(desktopActions.removeWidget, input);
  },
});
