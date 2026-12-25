import {
  connectionsActions,
  type apiPreviewSchema,
  type connectorSchema,
} from "@fungi.computer/agar/settings/connections";
import { queryOptions, skipToken } from "@tanstack/react-query";
import type * as z from "zod";
import type { Settings } from "../../settings.js";

type Run = Pick<Settings, "run">;
export type Connector = z.output<typeof connectorSchema>;
export type ApiPreview = z.output<typeof apiPreviewSchema>;
export type AgentName = Readonly<{ agentId: string; name: string }>;
export type ComputerName = Readonly<{ computerId: string; name: string }>;
export type Repositories = z.output<
  typeof connectionsActions.repositories.output
>;
/** A repository that still waits for the person to finish at GitHub. */
export type Attempt = Repositories["pending"][number];
export type GitGrant = z.output<
  typeof connectionsActions.gitAccess.output
>["grants"][number];

const key = ["settings", "connections"] as const;

/** The Apps, APIs and Team Git, with the names a page needs beside them. */
export const connectorsQuery = (settings: Run) =>
  queryOptions({
    queryKey: [...key, "connectors"],
    queryFn: ({ signal }) =>
      settings.run(connectionsActions.connectors, {}, { signal }),
    retry: false,
    // A provider's sign-in finishes in another tab.
    refetchOnWindowFocus: "always",
  });

export const agentConnectorsQuery = (settings: Run, agentId: string) =>
  queryOptions({
    queryKey: [...key, "agent-connectors", agentId],
    queryFn: ({ signal }) =>
      settings.run(connectionsActions.agentConnectors, { agentId }, { signal }),
    retry: false,
  });

export const agentComputersQuery = (settings: Run, agentId: string) =>
  queryOptions({
    queryKey: [...key, "agent-computers", agentId],
    queryFn: ({ signal }) =>
      settings.run(connectionsActions.agentComputers, { agentId }, { signal }),
    retry: false,
  });

export const providersQuery = (settings: Run) =>
  queryOptions({
    queryKey: [...key, "providers"],
    queryFn: ({ signal }) =>
      settings.run(connectionsActions.providers, {}, { signal }),
    retry: false,
    staleTime: 60_000,
  });

export const apiQuery = (settings: Run, connectorId: string) =>
  queryOptions({
    queryKey: [...key, "api", connectorId],
    queryFn: ({ signal }) =>
      settings.run(connectionsActions.api, { connectorId }, { signal }),
    retry: false,
  });

export const repositoriesQuery = (settings: Run) =>
  queryOptions({
    queryKey: [...key, "repositories"],
    queryFn: ({ signal }) =>
      settings.run(connectionsActions.repositories, {}, { signal }),
    retry: false,
  });

/** Ask until GitHub knows; the person may finish in another tab. */
export const attemptQuery = (settings: Run, attempt: Attempt | null) =>
  queryOptions({
    queryKey: [...key, "attempt", attempt?.requestId],
    queryFn:
      attempt === null
        ? skipToken
        : ({ signal }) =>
            settings.run(connectionsActions.checkRepository, attempt, {
              signal,
            }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchInterval: (query) =>
      query.state.data?.status === "pending" ? 3000 : false,
  });

export const gitAccessQuery = (settings: Run) =>
  queryOptions({
    queryKey: [...key, "git-access"],
    queryFn: ({ signal }) =>
      settings.run(connectionsActions.gitAccess, {}, { signal }),
    retry: false,
  });

export const trackerKey = [...key, "tracker"] as const;
