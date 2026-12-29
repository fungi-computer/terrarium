import {
  SettingsLinkRow,
  SettingsSectionHead,
} from "@fungi.computer/tourtois/settings-item";
import { SectionHeading } from "@fungi.computer/caps/blocks/section-heading";
import { SettingsRefusal } from "@fungi.computer/agar/settings";
import { connectionsActions } from "@fungi.computer/agar/settings/connections";
import type {
  ConnectorsTarget,
  Navigate,
} from "@fungi.computer/tourtois/settings-sections";
import { useSettings } from "../../settings.js";
import { failed } from "../shared/notice.js";
import { ConnectorAdd } from "./add-api.js";
import {
  connectorsQuery,
  providersQuery,
  repositoriesQuery,
} from "./queries.js";
import { ConnectorTest } from "./test-api.js";
import { Fragment, useEffect } from "react";
import { toast } from "@fungi.computer/caps/components/toaster";
import { WORKBENCH_NOTICES } from "@fungi.computer/tourtois/website-channels";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Sigil } from "@fungi.computer/sigils";
import { AppIcon } from "@fungi.computer/tourtois/app-icon";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ActionRow } from "@fungi.computer/caps/components/action-row";
import { DataList, DataRow } from "@fungi.computer/caps/components/data-list";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@fungi.computer/caps/components/tabs";
import { Field } from "@fungi.computer/caps/components/field";
import { Select } from "@fungi.computer/caps/components/select";
import { Button } from "@fungi.computer/caps/components/button";
import { TeamGitPermissions } from "./team-git.js";
import { ConnectorGitHub } from "./github.js";
import { ConnectorAppAccess } from "./app-access.js";

export function Connectors({
  target,
  onNavigate,
}: {
  target: ConnectorsTarget;
  onNavigate: Navigate;
}) {
  const settings = useSettings();
  const isOwner = settings.identity.role === "Owner";
  const client = useQueryClient();
  const directory = useQuery(connectorsQuery(settings));
  const github = useQuery({
    ...repositoriesQuery(settings),
    enabled:
      target.kind === "list" &&
      settings.offers(connectionsActions.repositories),
  });
  const githubComputerCount = new Set(
    github.data?.connections.map((connection) => connection.computerId),
  ).size;
  // A Hub without its GitHub App has nothing here a customer could act on.
  const githubOff =
    !settings.offers(connectionsActions.repositories) ||
    (github.error instanceof SettingsRefusal &&
      github.error.code === "github_not_configured");
  const githubFailure = githubOff ? null : github.error;
  const { refetch: retryGithub } = github;
  useEffect(() => {
    if (githubFailure === null) return;
    toast.error(failed("GitHub connections didn't load", githubFailure), {
      toasterId: WORKBENCH_NOTICES,
      action: { label: "Retry", onClick: () => void retryGithub() },
    });
  }, [githubFailure, retryGithub]);
  const githubDetail =
    target.kind === "connector" && target.connectorId === "github";
  const oversized =
    directory.error instanceof SettingsRefusal &&
    directory.error.status === 413;
  const agents = directory.data?.agents ?? [];
  const computers = directory.data?.computers ?? [];
  const apps = directory.data?.apps ?? [];
  const oauthProviders = useQuery({
    ...providersQuery(settings),
    enabled: target.kind === "new" && isOwner,
  });
  // OpenAPI connectors are listed and shared in the Connectors panel above.
  const listed = directory.data?.connectors.filter(
    (connector) => connector.kind !== "openapi",
  );
  const selected =
    target.kind === "connector"
      ? directory.data?.connectors.find(
          (connector) => connector.id === target.connectorId,
        )
      : undefined;
  const selectedAgents =
    target.kind === "agent"
      ? agents.filter((agent) => agent.agentId === target.agentId)
      : agents;
  if (target.kind === "new")
    return (
      <section
        className="tourtois-settings-content tourtois-connectors"
        aria-label="Connectors"
      >
        <ConnectorAdd
          isOwner={isOwner}
          agents={agents}
          agentUse={directory.data?.agentUse}
          agentsLoading={directory.isPending}
          agentsFailure={directory.error}
          oauthProviders={oauthProviders.data?.providers ?? []}
          onCancel={() => {
            onNavigate({ category: "connectors", target: { kind: "list" } });
          }}
          onSaved={(receipt) => {
            void client.invalidateQueries({
              queryKey: connectorsQuery(settings).queryKey,
            });
            onNavigate({
              category: "connectors",
              target: { kind: "connector", connectorId: receipt.connectorId },
            });
          }}
        />
      </section>
    );
  return (
    <section
      className={`tourtois-connectors${target.kind === "list" ? "" : " tourtois-settings-content"}${githubDetail ? " tourtois-github-settings" : ""}`}
      aria-label="Connectors"
    >
      {target.kind === "list" ? (
        <SettingsSectionHead
          title="Apps and repositories"
          note="Apps and Git repositories your Agents can reach."
        />
      ) : (
        <>
          <SectionHeading>Connectors</SectionHeading>
          <p className="tourtois-settings-lede">
            Apps and Git repositories your Agents can reach. Credentials stay
            with the Team.
          </p>
        </>
      )}
      <Tabs
        value={target.kind === "agent" ? "agents" : "connectors"}
        onValueChange={(value) => {
          onNavigate({
            category: "connectors",
            target:
              value === "agents"
                ? { kind: "agent", agentId: agents[0]?.agentId ?? null }
                : { kind: "list" },
          });
        }}
      >
        <TabsList variant="segmented" aria-label="Connector views">
          <TabsTrigger value="connectors">By Connector</TabsTrigger>
          <TabsTrigger value="agents">By Agent</TabsTrigger>
        </TabsList>
        <TabsContent
          className="tourtois-connector-panel"
          value={target.kind === "agent" ? "agents" : "connectors"}
        >
          {directory.isPending ? <p>Loading Connectors…</p> : null}
          {directory.isError ? (
            <div role="status">
              <p>
                {oversized
                  ? "There are too many Connectors or access grants to display. Remove unused entries before reopening Connectors."
                  : failed("Connectors could not be loaded", directory.error)}
              </p>
              {!oversized ? (
                <Button
                  size="sm"
                  onClick={() => {
                    void directory.refetch();
                  }}
                >
                  Retry Connectors
                </Button>
              ) : null}
            </div>
          ) : null}
          {target.kind === "list" ? (
            <DataList density="compact" aria-label="Team Connectors">
              {githubOff ? null : (
                <SettingsLinkRow
                  icon={<Sigil name="connected" />}
                  title="GitHub"
                  summary={
                    github.isError ? null : (
                      <small>
                        {github.isPending
                          ? "Loading…"
                          : `${String(githubComputerCount)} ${githubComputerCount === 1 ? "Computer" : "Computers"}`}
                      </small>
                    )
                  }
                  onSelect={() => {
                    onNavigate({
                      category: "connectors",
                      target: { kind: "connector", connectorId: "github" },
                    });
                  }}
                />
              )}
              {listed?.map((connector) => (
                <SettingsLinkRow
                  key={connector.id}
                  icon={
                    connector.kind === "git" ? (
                      <Sigil name="read" />
                    ) : (
                      <AppIcon
                        roles={[]}
                        icon={
                          apps.find(
                            (app) =>
                              app.installationId === connector.installationId,
                          )?.icon ?? null
                        }
                      />
                    )
                  }
                  title={connector.name}
                  summary={
                    <small>
                      {String(connector.access.length)}{" "}
                      {connector.access.length === 1 ? "Agent" : "Agents"}
                    </small>
                  }
                  onSelect={() => {
                    onNavigate({
                      category: "connectors",
                      target: { kind: "connector", connectorId: connector.id },
                    });
                  }}
                />
              ))}
            </DataList>
          ) : null}
          {target.kind === "agent" ? (
            <>
              <Field orientation="horizontal" label="Agent">
                <Select
                  aria-label="Agent Connector access"
                  value={target.agentId ?? ""}
                  onChange={(event) => {
                    onNavigate({
                      category: "connectors",
                      target: {
                        kind: "agent",
                        agentId: event.currentTarget.value || null,
                      },
                    });
                  }}
                >
                  <option value="">Choose an Agent</option>
                  {agents.map((agent) => (
                    <option key={agent.agentId} value={agent.agentId}>
                      {agent.name}
                    </option>
                  ))}
                </Select>
              </Field>
              {directory.isSuccess && agents.length === 0 ? (
                <p>No Agents in this Team yet.</p>
              ) : null}
              {selectedAgents.length > 0 ? (
                <DataList
                  density="compact"
                  aria-label="Selected Agent Connectors"
                >
                  {listed?.map((connector) => (
                    <Fragment key={connector.id}>
                      {connector.kind === "git" ? (
                        <TeamGitPermissions
                          rowsOnly
                          agents={agents}
                          isOwner={isOwner}
                          {...(target.agentId
                            ? { agentId: target.agentId }
                            : {})}
                        />
                      ) : (
                        <>
                          <ConnectorAppAccess
                            rowsOnly
                            connector={connector}
                            byAgent
                            icon={
                              <AppIcon
                                roles={[]}
                                icon={
                                  apps.find(
                                    (app) =>
                                      app.installationId ===
                                      connector.installationId,
                                  )?.icon ?? null
                                }
                              />
                            }
                            agents={selectedAgents}
                            computers={computers}
                          />
                        </>
                      )}
                    </Fragment>
                  ))}
                </DataList>
              ) : null}
            </>
          ) : null}
          {target.kind === "connector" ? (
            <ActionRow
              density="compact"
              aria-label="Back to Connectors"
              icon={<ChevronLeft aria-hidden="true" />}
              label="Connectors"
              onClick={() => {
                onNavigate({
                  category: "connectors",
                  target: { kind: "list" },
                });
              }}
            />
          ) : null}
          {githubDetail ? (
            <ConnectorGitHub
              onAddComputer={() => {
                onNavigate({ category: "computers" });
              }}
            />
          ) : null}
          {target.kind === "connector" && selected ? (
            selected.kind === "git" ? (
              <TeamGitPermissions agents={agents} isOwner={isOwner} />
            ) : (
              <>
                <DataList>
                  <DataRow>
                    <span className="size-7 shrink-0">
                      <AppIcon
                        roles={[]}
                        icon={
                          apps.find(
                            (app) =>
                              app.installationId === selected.installationId,
                          )?.icon ?? null
                        }
                      />
                    </span>
                    <div>
                      <SettingsSectionHead title={selected.name} />
                      <p className="text-sm">{selected.description}</p>
                    </div>
                  </DataRow>
                </DataList>
                {agents.length === 0 ? (
                  <p>No Agents in this Team yet.</p>
                ) : null}
                <ConnectorAppAccess
                  connector={selected}
                  agents={selectedAgents}
                  computers={computers}
                />
                {selected.kind === "openapi" ? (
                  <ConnectorTest connectorId={selected.id} isOwner={isOwner} />
                ) : null}
                {apps
                  .filter(
                    (app) => app.installationId === selected.installationId,
                  )
                  .map((app) => (
                    <ActionRow
                      key={app.appKey}
                      density="compact"
                      label={`What ${selected.name} may do`}
                      description="App permissions"
                      trailing={<ChevronRight aria-hidden="true" />}
                      onClick={() => {
                        onNavigate({
                          category: "apps",
                          appKey: app.appKey,
                          section: "permissions",
                        });
                      }}
                    />
                  ))}
              </>
            )
          ) : null}
          {target.kind === "connector" &&
          directory.data &&
          !selected &&
          !githubDetail ? (
            <p>This Connector is no longer available.</p>
          ) : null}
        </TabsContent>
      </Tabs>
    </section>
  );
}
