import { failureMessage } from "@fungi.computer/agar/errors";
import { toast } from "@fungi.computer/caps/components/toaster";
import {
  addressKey,
  type AppPermissionFacts,
} from "@fungi.computer/nacre/app-directory";
import {
  AppPermissionsView,
  AppUpdateCard,
} from "@fungi.computer/nacre/app-permissions/view";
import { appPermissionActions } from "@fungi.computer/nacre/app-permissions/settings-actions";
import {
  useSettingsLeaveGuard,
  type SettingsLeaveState,
} from "@fungi.computer/tourtois/settings-leave-guard";
import { WORKBENCH_NOTICES } from "@fungi.computer/tourtois/website-channels";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useSettings } from "../../settings.js";
import { appPermissionsPort } from "./permissions-port.js";
import { appsQuery } from "./queries.js";

/** One App's permissions: the shared editor, with a newer version above it. */
export function AppPermissions({
  selectedKey,
  onAccepted,
}: Readonly<{
  selectedKey: string | null;
  onAccepted: () => Promise<void>;
}>) {
  const settings = useSettings();
  const { data } = useQuery(appsQuery(settings));
  const app = data?.apps.find(
    ({ address }) => addressKey(address) === selectedKey,
  );
  if (app === undefined || selectedKey === null) return null;
  return (
    <SelectedApp
      key={selectedKey}
      appKey={selectedKey}
      appName={app.displayName ?? app.appId}
      available={app.permission?.availableUpdate}
      onAccepted={onAccepted}
    />
  );
}

function SelectedApp({
  appKey,
  appName,
  available,
  onAccepted,
}: Readonly<{
  appKey: string;
  appName: string;
  available: AppPermissionFacts["availableUpdate"];
  onAccepted: () => Promise<void>;
}>) {
  const settings = useSettings();
  const port = useMemo(() => appPermissionsPort(settings), [settings]);
  const [leave, setLeave] = useState<SettingsLeaveState>("clean");
  const [revision, setRevision] = useState(0);
  const notice = {
    id: `app-update:${appKey}`,
    toasterId: WORKBENCH_NOTICES,
    closeButton: true,
  };
  const choose = useMutation({
    mutationFn: (releaseId: string) =>
      settings.ask(appPermissionActions.chooseVersion, { appKey, releaseId }),
    onSuccess: async (answer) => {
      if (answer.outcome === "refused" || answer.outcome === "unconfirmed")
        toast.error(answer.reason, notice);
      if (answer.outcome === "cancelled") return;
      await onAccepted();
      // The editor reads on mount, including an update that is now waiting.
      setRevision((value) => value + 1);
    },
    onError: (cause) => {
      toast.error(
        failureMessage(`${appName} could not be updated`, cause),
        notice,
      );
    },
  });
  useSettingsLeaveGuard(() => (choose.isPending ? "pending" : leave));
  return (
    <>
      {available !== undefined && (
        <AppUpdateCard
          kind="available"
          appName={appName}
          update={available}
          canDecide={settings.offers(appPermissionActions.chooseVersion)}
          disabled={leave !== "clean" || choose.isPending}
          retry={false}
          onUpdate={() => {
            choose.mutate(available.releaseId);
          }}
        />
      )}
      <AppPermissionsView
        key={revision}
        port={port}
        appKey={appKey}
        onAccepted={onAccepted}
        onStateChange={setLeave}
      />
    </>
  );
}
