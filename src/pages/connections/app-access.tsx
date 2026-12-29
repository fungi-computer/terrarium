import { SettingsRefusal } from "@fungi.computer/agar/settings";
import { connectionsActions } from "@fungi.computer/agar/settings/connections";
import { useSettings } from "../../settings.js";
import { failed } from "../shared/notice.js";
import { ConnectorAccessRow } from "./access-row.js";
import type { ReactNode } from "react";
import { connectorIds } from "./ids.js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import {
  agentComputersQuery,
  agentConnectorsQuery,
  connectorsQuery,
  type AgentName,
  type ComputerName,
  type Connector,
} from "./queries.js";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { Select } from "@fungi.computer/caps/components/select";
import { Button } from "@fungi.computer/caps/components/button";

function AgentAppAccess({
  agent,
  connector,
  computers,
  byAgent = false,
  icon,
}: {
  agent: AgentName;
  connector: Connector;
  computers: readonly ComputerName[];
  byAgent?: boolean;
  icon?: ReactNode;
}) {
  const settings = useSettings();
  const query = useQuery({
    ...agentConnectorsQuery(settings, agent.agentId),
    enabled: connector.kind === "app",
  });
  const attachedComputers = useQuery({
    ...agentComputersQuery(settings, agent.agentId),
    enabled: connector.requiresComputer,
  });
  const choices = computers.filter(
    (computer) =>
      attachedComputers.data?.computerIds.includes(computer.computerId) &&
      (connector.allowedComputerIds === null ||
        connector.allowedComputerIds.includes(computer.computerId)),
  );
  const client = useQueryClient();
  const available = query.data?.connectors.find(
    (item) =>
      item.target.kind === "app" &&
      item.target.installationId === connector.installationId,
  );
  const relationship = connector.relationships.find(
    (item) => item.agentId === agent.agentId,
  );
  const grant = connector.access.find(
    (item) =>
      item.subject.kind === "agent" && item.subject.id === agent.agentId,
  );
  const attachment =
    connector.kind === "openapi"
      ? relationship?.attached && grant && grant.level !== "custom"
        ? {
            attachmentId: relationship.attachmentId,
            version: relationship.version,
            level: grant.level,
            computerId: null,
          }
        : null
      : available?.attachment;
  const [computerId, setComputerId] = useState("");
  const [requestedLevel, setRequestedLevel] = useState<"read" | "write" | null>(
    null,
  );
  const level = requestedLevel ?? attachment?.level ?? "none";
  const [message, setMessage] = useState<string | null>(null);
  const selectedComputer =
    computerId !== "" ? computerId : (attachment?.computerId ?? "");
  const save = useMutation({
    mutationFn: async ({
      level,
      computerId,
    }: {
      level: "none" | "read" | "write";
      computerId: string;
    }) => {
      setMessage(null);
      if (
        connector.kind === "app" &&
        (!query.data || !connector.installationId)
      )
        throw new Error("Connector access has not loaded");
      if (level === "none") {
        if (!attachment) return;
        await settings.run(connectionsActions.detach, {
          agentId: agent.agentId,
          attachmentId: attachment.attachmentId,
          requestId: connectorIds.request.generate(),
        });
      } else {
        const relationship = connector.relationships.find(
          (item) => item.agentId === agent.agentId,
        );
        await settings.run(connectionsActions.attach, {
          agentId: agent.agentId,
          attachmentId:
            attachment?.attachmentId ??
            relationship?.attachmentId ??
            connectorIds.attachment.generate(),
          expectedVersion: attachment?.version ?? relationship?.version ?? 0,
          requestId: connectorIds.request.generate(),
          target:
            connector.kind === "openapi"
              ? { kind: "openapi", connectorId: connector.id }
              : {
                  kind: "app",
                  installationId: z
                    .string()
                    .min(1)
                    .parse(connector.installationId),
                },
          level,
          computerId: connector.requiresComputer ? computerId : null,
        });
      }
    },
    onSuccess: async () => {
      if (connector.kind === "app") await query.refetch({ throwOnError: true });
      await client.invalidateQueries({
        queryKey: connectorsQuery(settings).queryKey,
      });
      setRequestedLevel(null);
      setMessage("Access saved.");
    },
    onError: async (cause, input) => {
      setRequestedLevel(null);
      setComputerId("");
      const code =
        cause instanceof SettingsRefusal ? (cause.code ?? cause.message) : null;
      setMessage(
        code === "binding_name_conflict"
          ? "This Agent already has a Connector with that name. Review its Connectors before trying again."
          : cause instanceof SettingsRefusal && cause.status === 409
            ? "Changed elsewhere. Review and save again."
            : cause instanceof SettingsRefusal && cause.status === 403
              ? input.computerId !== ""
                ? `This Computer isn't available to ${connector.name} for ${agent.name}.`
                : "You cannot change this Agent's access."
              : connector.kind === "openapi" &&
                  cause instanceof SettingsRefusal &&
                  cause.status === 503
                ? "OpenAPI Agent access isn't enabled in this environment. No access was granted."
                : failed("Access could not be saved", cause),
      );
      console.error("Connector access change failed", cause);
      await Promise.all([
        ...(connector.kind === "app" ? [query.refetch()] : []),
        client.invalidateQueries({
          queryKey: connectorsQuery(settings).queryKey,
        }),
      ]);
    },
  });
  const showComputer = connector.requiresComputer && level !== "none";
  return (
    <ConnectorAccessRow
      groupLabel={agent.name}
      label={byAgent ? connector.name : agent.name}
      status={message}
      icon={byAgent ? icon : null}
      computer={showComputer}
      controls={
        connector.kind === "app" && query.isPending ? (
          <p>Loading access…</p>
        ) : connector.kind === "app" && query.isError ? (
          <Button
            size="sm"
            onClick={() => {
              void query.refetch();
            }}
          >
            Retry access
          </Button>
        ) : connector.kind === "app" && !available ? (
          <p>This App is not available to this Agent.</p>
        ) : (
          <>
            {showComputer ? (
              <span className="tourtois-connector-select-slot">
                <Select
                  aria-label={`${agent.name} ${connector.name} Computer`}
                  disabled={
                    save.isPending ||
                    !connector.computerPolicyConfigured ||
                    !attachedComputers.data
                  }
                  value={selectedComputer}
                  onChange={(event) => {
                    const pin = event.currentTarget.value;
                    setComputerId(pin);
                    if (pin !== "") save.mutate({ level, computerId: pin });
                  }}
                >
                  <option value="">Choose a Computer</option>
                  {choices.map((computer) => (
                    <option
                      key={computer.computerId}
                      value={computer.computerId}
                    >
                      {computer.name}
                    </option>
                  ))}
                </Select>
              </span>
            ) : null}
            <span className="tourtois-connector-select-slot">
              <Select
                aria-label={`${agent.name} ${connector.name} access`}
                value={level}
                disabled={
                  save.isPending ||
                  connector.status !== "available" ||
                  (level === "none" &&
                    connector.requiresComputer &&
                    !connector.computerPolicyConfigured)
                }
                onChange={(event) => {
                  const next = z
                    .enum(["none", "read", "write"])
                    .parse(event.currentTarget.value);
                  if (
                    connector.requiresComputer &&
                    next !== "none" &&
                    selectedComputer === ""
                  ) {
                    setRequestedLevel(next);
                    setMessage("Choose a Computer to save access.");
                    return;
                  }
                  setRequestedLevel(null);
                  save.mutate({ level: next, computerId: selectedComputer });
                }}
              >
                <option value="none">No access</option>
                {connector.levels.map((level) => (
                  <option key={level} value={level}>
                    {level === "write" ? "Read + write" : "Read"}
                  </option>
                ))}
              </Select>
            </span>
          </>
        )
      }
      details={
        connector.levels.length === 0 ? (
          <p>Agents cannot use connections yet.</p>
        ) : (connector.requiresComputer &&
            !connector.computerPolicyConfigured) ||
          connector.status !== "available" ||
          (showComputer && choices.length === 0) ? (
          <>
            {connector.requiresComputer &&
            !connector.computerPolicyConfigured ? (
              <p>
                Choose which Computers this App may use in App permissions
                first.
              </p>
            ) : null}
            {connector.status !== "available" ? (
              <p>This App is currently unavailable.</p>
            ) : null}
            {showComputer && choices.length === 0 ? (
              <p>
                No eligible Computers are attached to this Agent. Attach a
                Computer permitted by the App first.
              </p>
            ) : null}
            {attachedComputers.isError ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void attachedComputers.refetch();
                }}
              >
                Retry Computers
              </Button>
            ) : null}
          </>
        ) : null
      }
    />
  );
}

export function ConnectorAppAccess({
  connector,
  agents,
  computers,
  byAgent = false,
  icon,
  rowsOnly = false,
}: {
  connector: Connector;
  agents: readonly AgentName[];
  computers: readonly ComputerName[];
  byAgent?: boolean;
  icon?: ReactNode;
  rowsOnly?: boolean;
}) {
  const rows = agents.map((agent) => (
    <AgentAppAccess
      key={agent.agentId}
      agent={agent}
      connector={connector}
      computers={computers}
      byAgent={byAgent}
      icon={icon}
    />
  ));
  return rowsOnly ? (
    <>{rows}</>
  ) : (
    <DataList aria-label={`${connector.name} Agent access`}>{rows}</DataList>
  );
}
