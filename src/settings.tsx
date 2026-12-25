import type { AppRoot } from "@fungi.computer/agar";
import {
  createSettingsClient,
  describeSettings,
  SettingsRefusal,
  teamSettings,
  type SettingsAction,
  type SettingsClient,
  type SettingsDescription,
  type SettingsQuestion,
} from "@fungi.computer/agar/settings";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useMemo, type ReactNode } from "react";

/** The host's Settings, and what this person can do with them. */
export type Settings = SettingsClient &
  Readonly<{
    /** Whose Settings these are, and the person's role. */
    identity: SettingsDescription["identity"];
    /** Whether this host offers an action or a question to this person. */
    offers: (
      offered: Pick<SettingsAction | SettingsQuestion, "name">,
    ) => boolean;
  }>;

const SettingsContext = createContext<Settings | null>(null);

export function useSettings(): Settings {
  const settings = useContext(SettingsContext);
  if (settings === null) throw new Error("useSettings needs its provider");
  return settings;
}

/** Settings over this App's own handle, read again after a changed grant. */
export const settingsClientOf = (app: AppRoot): SettingsClient =>
  createSettingsClient(() => app.capabilities.require(teamSettings));

/** Refusals that say nothing about the person's role. */
const sameRole = new Set([
  "terms_acceptance_required",
  "team_suspended",
  "plan_limit",
]);

/**
 * The same client, which reports a refusal that means the person's role may
 * have changed: what they are offered is then read again.
 */
export const noticingRole = (
  client: SettingsClient,
  onRoleChanged: () => void,
): SettingsClient => ({
  ...client,
  run: async (action, input, options) => {
    try {
      return await client.run(action, input, options);
    } catch (cause) {
      if (
        cause instanceof SettingsRefusal &&
        cause.status === 403 &&
        !sameRole.has(cause.code ?? "")
      )
        onRoleChanged();
      throw cause;
    }
  },
});

/** Who is here and what they may do; read again after a new Team name. */
export const descriptionKey = ["settings", "description"] as const;
const descriptionQuery = (client: SettingsClient) =>
  queryOptions({
    queryKey: descriptionKey,
    queryFn: ({ signal }) => client.run(describeSettings, {}, { signal }),
  });
export const useSettingsDescription = (client: SettingsClient) =>
  useQuery(descriptionQuery(client));

export function SettingsProvider({
  client,
  description,
  children,
}: Readonly<{
  client: SettingsClient;
  description: SettingsDescription;
  children: ReactNode;
}>) {
  const cache = useQueryClient();
  const settings = useMemo<Settings>(() => {
    const offered = new Set([...description.actions, ...description.questions]);
    return {
      ...noticingRole(client, () => {
        void cache.invalidateQueries({ queryKey: descriptionKey });
      }),
      identity: description.identity,
      offers: ({ name }) => offered.has(name),
    };
  }, [cache, client, description]);
  return (
    <SettingsContext.Provider value={settings}>
      {children}
    </SettingsContext.Provider>
  );
}
