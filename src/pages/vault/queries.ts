import { vaultActions } from "@fungi.computer/agar/settings/vault";
import { queryOptions } from "@tanstack/react-query";
import type * as z from "zod";
import type { Settings } from "../../settings.js";

type Run = Pick<Settings, "run">;

export type Vault = z.output<typeof vaultActions.read.output>;
export type Credential = Vault["credentials"][number];
export type AgentModels = z.output<typeof vaultActions.agentModels.output>;
export type Use = z.output<typeof vaultActions.usage.output>["uses"][number];

export const vaultQuery = (settings: Run) =>
  queryOptions({
    queryKey: ["settings", "vault", "list"],
    queryFn: ({ signal }) => settings.run(vaultActions.read, {}, { signal }),
  });
export const usageQuery = (settings: Run, connectionId: string) =>
  queryOptions({
    queryKey: ["settings", "vault", "usage", connectionId],
    queryFn: ({ signal }) =>
      settings.run(vaultActions.usage, { connectionId }, { signal }),
  });
export const modelKeyUsageQuery = (settings: Run, keyId: string) =>
  queryOptions({
    queryKey: ["settings", "vault", "model-key-usage", keyId],
    queryFn: ({ signal }) =>
      settings.run(vaultActions.modelKeyUsage, { keyId }, { signal }),
  });
export const agentModelsQuery = (settings: Run) =>
  queryOptions({
    queryKey: ["settings", "vault", "agent-models"],
    queryFn: ({ signal }) =>
      settings.run(vaultActions.agentModels, {}, { signal }),
  });
export const teamDefaultQuery = (settings: Run) =>
  queryOptions({
    queryKey: ["settings", "vault", "team-default"],
    queryFn: ({ signal }) =>
      settings.run(vaultActions.teamDefault, {}, { signal }),
  });
