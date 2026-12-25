import { appPermissionActions } from "@fungi.computer/nacre/app-permissions/settings-actions";
import { AppRemoval, RemovedApps } from "@fungi.computer/tourtois/app-removal";
import type { Accepted } from "@fungi.computer/tourtois/settings-sections";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSettings } from "../../settings.js";
import { useQuestion } from "../shared/use-question.js";
import { removedAppsQuery } from "./queries.js";

/** The way to remove one App; the host asks before it does. */
export function RemoveApp({
  appKey,
  name,
  needed,
  onAccepted,
}: Readonly<{
  appKey: string;
  name: string;
  /** Why this App can't be removed; null when it can. */
  needed: string | null;
  onAccepted: Accepted;
}>) {
  const settings = useSettings();
  const client = useQueryClient();
  const remove = useQuestion(appPermissionActions.remove, {
    done: `${name} was removed. You can add it back under App permissions.`,
    failed: `${name} wasn't removed`,
    onDone: async () => {
      await client.invalidateQueries({
        queryKey: removedAppsQuery(settings).queryKey,
      });
      await onAccepted();
    },
  });
  return (
    <AppRemoval
      name={name}
      busy={remove.isPending}
      needed={needed}
      onRemove={() => {
        remove.mutate({ appKey });
      }}
    />
  );
}

/** What was removed, and the way back for each. */
export function RemovedAppList({
  onAccepted,
}: Readonly<{ onAccepted: Accepted }>) {
  const settings = useSettings();
  const { data, refetch } = useQuery(removedAppsQuery(settings));
  const addBack = useQuestion(appPermissionActions.addBack, {
    done: "The App is back.",
    failed: "The App wasn't added back",
    onDone: async () => {
      await refetch();
      await onAccepted();
    },
  });
  return (
    <RemovedApps
      apps={data?.apps ?? []}
      busy={addBack.isPending}
      onAddBack={({ appKey }) => {
        addBack.mutate({ appKey });
      }}
    />
  );
}
