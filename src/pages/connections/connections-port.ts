import { connectionsActions } from "@fungi.computer/agar/settings/connections";
import type { ConnectionsPort } from "@fungi.computer/tourtois/platform-controls";
import type { Settings } from "../../settings.js";
import { Connectors } from "./connectors.js";

/**
 * The Connections page over this host's Settings: MCP servers and APIs in one
 * list, one grant per Agent. Tokens are typed in the host's own window.
 */
export function connectionsPort({
  run,
  ask,
  offers,
}: Pick<Settings, "run" | "ask" | "offers">): ConnectionsPort {
  const canManage = offers(connectionsActions.changeAccess);
  return {
    canManage,
    list: () => run(connectionsActions.list, {}),
    addInHost: async () => {
      const answer = await ask(connectionsActions.addService, {});
      if (answer.outcome === "refused" || answer.outcome === "unconfirmed")
        throw new Error(answer.reason);
    },
    grant: async ({ connectionId, agentId, access }) => {
      await run(connectionsActions.changeAccess, {
        connectionId,
        agentId,
        access,
      });
    },
    ungrant: async (connectionId, agentId) => {
      await run(connectionsActions.changeAccess, {
        connectionId,
        agentId,
        access: null,
      });
    },
    remove: async (connectionId) => {
      await run(connectionsActions.remove, { connectionId });
    },
    tools: async (connectionId) =>
      (await run(connectionsActions.tools, { connectionId })).tools,
    reads: async (connectionId) =>
      (await run(connectionsActions.reads, { connectionId })).tools,
    confirmReads: async (connectionId, names) => {
      await run(connectionsActions.confirmReads, {
        connectionId,
        names: [...names],
      });
    },
    // APIs are edited on their own page below.
    editor: (connection) =>
      connection.kind === "openapi"
        ? { kind: "connector", connectorId: connection.connectionId }
        : null,
    ...(offers(connectionsActions.connectors) && { hostSections: Connectors }),
    ...(offers(connectionsActions.addApi) && {
      hostAdd: { label: "App or repository", target: { kind: "new" } },
    }),
  };
}
