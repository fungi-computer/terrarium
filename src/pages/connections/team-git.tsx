import { SettingsRefusal } from "@fungi.computer/agar/settings";
import { connectionsActions } from "@fungi.computer/agar/settings/connections";
import { SettingsSectionHead } from "@fungi.computer/tourtois/settings-item";
import { useSettings } from "../../settings.js";
import { failed } from "../shared/notice.js";
import { SectionHeading } from "@fungi.computer/caps/blocks/section-heading";
import { ConnectorAccessRow } from "./access-row.js";
import { Checkbox } from "@fungi.computer/caps/components/checkbox";
import { Sigil } from "@fungi.computer/sigils";
import {
  connectorsQuery,
  gitAccessQuery,
  type AgentName,
  type GitGrant,
} from "./queries.js";
import { Disclosure } from "@fungi.computer/caps/components/disclosure";
import { DataList, DataRow } from "@fungi.computer/caps/components/data-list";
import { TrackerRepository } from "./tracker.js";
import { Button } from "@fungi.computer/caps/components/button";
import { FormFooter } from "@fungi.computer/caps/components/field";
import { Select } from "@fungi.computer/caps/components/select";
import { useEffect, useState } from "react";
import * as z from "zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  SchemaForm,
  FormFields,
  field,
  useSchemaForm,
  useSchemaFormStatus,
} from "@fungi.computer/caps/form";
import { useSelector } from "@tanstack/react-form";
import { useSettingsLeaveGuard } from "@fungi.computer/tourtois/settings-leave-guard";

const OPERATIONS = [
  "git.team.list",
  "git.team.read",
  "git.team.write",
  "git.team.apps",
] as const satisfies readonly GitGrant["operations"][number][];
type Operation = (typeof OPERATIONS)[number];
const operationLabels = {
  "git.team.list": "List repositories",
  "git.team.read": "Read repositories",
  "git.team.write": "Write repositories",
  "git.team.apps": "Publish websites and Apps",
} satisfies Record<Operation, string>;

/** Which preset a grant is. Publishing is a separate choice, never part of one. */
function presetOf(operations: readonly Operation[]) {
  const git = new Set(operations.filter((name) => name !== "git.team.apps"));
  const reads = git.has("git.team.list") && git.has("git.team.read");
  if (reads && git.size === 2) return "read";
  return reads && git.size === 3 ? "write" : "custom";
}

type Draft = Readonly<{
  canonicalWrite?: boolean | undefined;
  operations: readonly Operation[];
  repositories: GitGrant["repositories"];
}>;
const uncertainMessage =
  "Status uncertain. Refresh and review before saving again.";
const sameSelection = (left: readonly string[], right: readonly string[]) =>
  left.length > 0 &&
  left.length === right.length &&
  left.every((name) => right.includes(name));
const editorValues = (grant: Draft | undefined) => ({
  // The confirmation belongs to these names, not whatever is checked later.
  confirmedNames:
    grant?.canonicalWrite === true &&
    grant.repositories.kind === "selected-repositories"
      ? [...grant.repositories.names]
      : [],
  operations: (grant?.operations ?? []).filter(
    (operation) => operation !== "git.team.apps",
  ),
  publishApps: grant?.operations.includes("git.team.apps") ?? false,
  repositories: grant?.repositories.kind ?? "selected-repositories",
  names:
    grant?.repositories.kind === "selected-repositories"
      ? [...grant.repositories.names]
      : [],
});

function grantEditorSchema(
  agentName: string,
  changePreset: (level: string) => void,
  readOperations: () => readonly Operation[],
  repositoryChoices: readonly Readonly<{ name: string; label: string }>[],
) {
  return z
    .object({
      confirmedNames: z.array(z.string()),
      operations: z.array(z.enum(OPERATIONS)).meta(
        field<readonly string[]>({
          label: "",
          kind: "icon-checkboxes",
          options: {
            "git.team.list": {
              label: operationLabels["git.team.list"],
              icon: <Sigil name="list" />,
            },
            "git.team.read": {
              label: operationLabels["git.team.read"],
              icon: <Sigil name="read" />,
            },
            "git.team.write": {
              label: operationLabels["git.team.write"],
              icon: <Sigil name="write" />,
            },
            "git.team.apps": {
              label: operationLabels["git.team.apps"],
              icon: <Sigil name="run" />,
            },
          },
          // The current preset remains an immediate save; keep its existing interaction.
          render: (control) => {
            const operations = readOperations();
            return (
              <span className="tourtois-connector-select-slot">
                <Select
                  id={control.id}
                  aria-label={`${agentName} Team Git access`}
                  aria-invalid={control["aria-invalid"]}
                  aria-describedby={control["aria-describedby"]}
                  disabled={control.disabled}
                  value={
                    operations.length === 0 ? "none" : presetOf(operations)
                  }
                  onChange={(event) => {
                    changePreset(event.currentTarget.value);
                  }}
                >
                  <option value="none">No access</option>
                  <option value="read">Read</option>
                  <option value="write">Read + write</option>
                  {/* Custom is a readout for a grant no preset matches, never a choice. */}
                  {operations.length > 0 &&
                  presetOf(operations) === "custom" ? (
                    <option value="custom" disabled>
                      Custom
                    </option>
                  ) : null}
                </Select>
              </span>
            );
          },
        }),
      ),
      publishApps: z
        .boolean()
        .meta(
          field({ label: operationLabels["git.team.apps"], kind: "checkbox" }),
        ),
      repositories: z
        .enum(["all-team-repositories", "selected-repositories"])
        .meta(
          field<string>({
            label: "Repositories",
            kind: "select",
            render: (control) => (
              <span className="tourtois-connector-select-slot">
                <Select
                  id={control.id}
                  aria-label={`${agentName} Team Git repositories`}
                  aria-invalid={control["aria-invalid"]}
                  aria-describedby={control["aria-describedby"]}
                  disabled={control.disabled}
                  value={control.value}
                  onBlur={control.onBlur}
                  onChange={(event) => {
                    control.onChange(event.currentTarget.value);
                  }}
                >
                  <option value="all-team-repositories">
                    All Team repositories
                  </option>
                  <option value="selected-repositories">
                    Selected repositories
                  </option>
                </Select>
              </span>
            ),
          }),
        ),
      names: z.array(z.string()).meta(
        field<readonly string[]>({
          label: "Select repositories",
          kind: "checkboxes",
          options: Object.fromEntries(
            repositoryChoices.map(({ name, label }) => [name, { label }]),
          ),
          when: (values) => values.repositories === "selected-repositories",
        }),
      ),
    })
    .transform((values): Draft => {
      const next = {
        operations: values.publishApps
          ? [...values.operations, "git.team.apps"]
          : values.operations,
        repositories:
          values.repositories === "all-team-repositories"
            ? { kind: "all-team-repositories" }
            : { kind: "selected-repositories", names: values.names },
      } satisfies Draft;
      if (
        values.repositories === "selected-repositories" &&
        values.operations.includes("git.team.read") &&
        values.operations.includes("git.team.write") &&
        sameSelection(values.names, values.confirmedNames)
      )
        return { ...next, canonicalWrite: true };
      return next;
    });
}

/** One Agent's row of the `git.team` sheet. The owner's grant is the whole
 * authority; the Computer's credential is invocation-local. */
function AgentGrantRow({
  agent,
  grant,
  onSaved,
  isOwner,
  byAgent,
  repositoryChoices,
}: Readonly<{
  agent: AgentName;
  grant: GitGrant | undefined;
  byAgent: boolean;
  repositoryChoices: readonly Readonly<{ name: string; label: string }>[];
  isOwner: boolean;
  onSaved: () => Promise<void>;
}>) {
  const settings = useSettings();
  const [more, setMore] = useState(false);
  const schema = grantEditorSchema(
    agent.name,
    changePreset,
    readOperations,
    repositoryChoices,
  );
  // Hub's program (Workers and DOM types) does not infer this form's values;
  // name its raw and parsed types instead.
  const model = useSchemaForm<
    z.input<ReturnType<typeof grantEditorSchema>>,
    z.output<ReturnType<typeof grantEditorSchema>>
  >({
    schema,
    defaultValues: editorValues(grant),
    onSubmit: async (next) => {
      if (!isOwner)
        return {
          kind: "refused",
          error: "Only a Team owner can change Team Git access.",
        };
      try {
        const command: z.output<
          typeof connectionsActions.changeGitAccess.input
        > = {
          agentId: agent.agentId,
          expectedVersion: grant?.version ?? null,
          operations: [...next.operations],
          repositories: next.repositories,
        };
        if (next.canonicalWrite === true) command.canonicalWrite = true;
        await settings.run(connectionsActions.changeGitAccess, command);
      } catch (cause) {
        if (
          cause instanceof SettingsRefusal &&
          cause.status === 400 &&
          next.repositories.kind === "selected-repositories"
        )
          return {
            kind: "refused",
            fields: { names: "Refresh the repository list and try again." },
          };
        model.form.reset(editorValues(grant));
        if (!(cause instanceof SettingsRefusal))
          return { kind: "refused", error: uncertainMessage };
        if (cause.status === 409) {
          try {
            await onSaved();
          } catch {
            return { kind: "refused", error: uncertainMessage };
          }
          return {
            kind: "refused",
            error: "Changed elsewhere. Review and save again.",
          };
        }
        return {
          kind: "refused",
          error:
            cause.status === 403
              ? "Only a Team owner can change Team Git access."
              : failed("Team Git access could not be saved", cause),
        };
      }
      try {
        await onSaved();
      } catch {
        return { kind: "refused", error: uncertainMessage };
      }
      return {
        kind: "saved",
        values: editorValues(next),
        message: "Team Git access saved.",
      };
    },
  });
  const { dirty: changed, submitting } = useSchemaFormStatus(model);
  const values = useSelector(model.form.store, (state) => state.values);
  const operations: readonly Operation[] = values.publishApps
    ? [...values.operations, "git.team.apps"]
    : values.operations;
  const pending = submitting || !isOwner;
  useEffect(() => {
    model.form.reset(editorValues(grant));
  }, [grant, model.form]);
  useSettingsLeaveGuard(() =>
    submitting
      ? "pending"
      : model.error === uncertainMessage
        ? "uncertain"
        : changed
          ? "dirty"
          : "clean",
  );
  function readOperations(): readonly Operation[] {
    const current = model.form.state.values;
    return current.publishApps
      ? [...current.operations, "git.team.apps"]
      : current.operations;
  }
  function changePreset(value: string): void {
    const level = z.enum(["none", "read", "write"]).safeParse(value);
    if (!level.success || pending) return;
    const operations: Operation[] =
      level.data === "none" ? [] : ["git.team.list", "git.team.read"];
    if (level.data === "write") operations.push("git.team.write");
    model.form.setFieldValue("confirmedNames", []);
    model.form.setFieldValue("operations", operations);
    if (level.data === "none") model.form.setFieldValue("publishApps", false);
    void model.submit();
  }
  function changePublish(publish: boolean): void {
    if (pending || model.form.state.values.operations.length === 0) return;
    model.form.setFieldValue("publishApps", publish);
    void model.submit();
  }

  return (
    <ConnectorAccessRow
      groupLabel={agent.name}
      label={byAgent ? "Team Git" : agent.name}
      icon={byAgent ? <Sigil name="read" /> : null}
      controls={
        <SchemaForm
          model={model}
          footer={null}
          disabled={pending}
          className="w-full"
        >
          <FormFields model={model} names={["operations"]} disabled={pending} />
        </SchemaForm>
      }
      status={model.error ?? model.saved}
      details={
        <>
          {/* Publishing sits on the row, not behind More, and saves at once like the preset. */}
          <label className="tourtois-team-git-publish">
            <Checkbox
              disabled={pending || values.operations.length === 0}
              checked={values.publishApps}
              onChange={(event) => {
                changePublish(event.currentTarget.checked);
              }}
            />
            <span>
              {operationLabels["git.team.apps"]}
              <span className="tourtois-team-git-publish-hint">
                {" "}
                · lets {agent.name} publish Sites and Apps from Team Git and
                change who can open a Site without asking, including new
                versions of forks that can act as you
              </span>
            </span>
          </label>
          {!isOwner ? (
            <p>Only a Team owner can change Team Git access.</p>
          ) : null}
          <Disclosure
            open={more}
            onOpenChange={setMore}
            summary={
              byAgent ? (
                "More…"
              ) : (
                <>
                  More<span className="sr-only"> for {agent.name}</span>…
                </>
              )
            }
            size="row"
          >
            {presetOf(operations) === "custom" && operations.length > 0 ? (
              <p>
                Custom grant:{" "}
                {operations
                  .map((operation) => operationLabels[operation])
                  .join(", ")}
              </p>
            ) : null}
            <FormFields
              model={model}
              names={["repositories", "names"]}
              disabled={pending}
            />
            <label className="tourtois-team-git-publish">
              <Checkbox
                aria-label={
                  "Allow " +
                  agent.name +
                  " to change selected repositories directly"
                }
                disabled={
                  pending ||
                  values.repositories !== "selected-repositories" ||
                  values.names.length === 0 ||
                  !values.operations.includes("git.team.read") ||
                  !values.operations.includes("git.team.write")
                }
                checked={
                  values.repositories === "selected-repositories" &&
                  sameSelection(values.names, values.confirmedNames)
                }
                onChange={(event) => {
                  model.form.setFieldValue(
                    "confirmedNames",
                    event.currentTarget.checked ? [...values.names] : [],
                  );
                }}
              />
              <span>
                Allow {agent.name} to change selected repositories directly
                <span className="tourtois-team-git-publish-hint">
                  {" "}
                  · changes the original repositories themselves, including
                  main, without a person merging. Can replace history and delete
                  branches. This does not allow approving or merging Changes.
                  Requires selected repositories and Read + write. Confirm again
                  when the selection changes, then Save.
                </span>
              </span>
            </label>
          </Disclosure>
          {more ? (
            <FormFooter divider={false}>
              {/* Only an Agent with unsaved changes carries the accent. */}
              <Button
                type="button"
                size="sm"
                variant={changed ? "primary" : "outline"}
                loading={submitting}
                disabled={pending}
                onClick={() => {
                  void model.submit();
                }}
              >
                Save {agent.name}
              </Button>
            </FormFooter>
          ) : null}
        </>
      }
    />
  );
}

/** The `git.team` permission sheet: which Agent may list, clone/pull and push
 * which of this Team's own repositories, and fork, publish and choose the
 * dashboard App as the owner in its own private Sessions. */
export function TeamGitPermissions({
  agents,
  isOwner,
  agentId,
  rowsOnly = false,
}: Readonly<{
  agents: readonly AgentName[];
  isOwner: boolean;
  agentId?: string;
  rowsOnly?: boolean;
}>) {
  const settings = useSettings();
  const client = useQueryClient();
  const access = useQuery(gitAccessQuery(settings));
  const message = access.isError
    ? failed("Team Git access couldn't be loaded", access.error)
    : null;

  const rows = agents
    .filter((agent) => agentId === undefined || agent.agentId === agentId)
    .map((agent) => (
      <AgentGrantRow
        key={agent.agentId}
        agent={agent}
        isOwner={isOwner}
        byAgent={agentId !== undefined}
        repositoryChoices={access.data?.repositories ?? []}
        grant={access.data?.grants.find(
          (grant) => grant.agentId === agent.agentId,
        )}
        onSaved={async () => {
          await access.refetch({ throwOnError: true });
          await client.invalidateQueries({
            queryKey: connectorsQuery(settings).queryKey,
          });
        }}
      />
    ));
  if (rowsOnly)
    return access.data ? (
      <>{rows}</>
    ) : (
      <DataRow>
        <p>{message ?? "Loading Team Git access…"}</p>
      </DataRow>
    );
  return (
    <section className="tourtois-team-git" aria-label="Team Git permissions">
      {agentId === undefined ? (
        <>
          <SectionHeading>Team Git</SectionHeading>
          <p className="tourtois-settings-lede">
            Agents reach this Team&apos;s repositories through their Computers.
            Credentials stay with the Team and never enter a Computer.
          </p>
          {settings.offers(connectionsActions.tracker) ? (
            <TrackerRepository isOwner={isOwner} />
          ) : null}
        </>
      ) : null}
      {message ? (
        <div role="status">
          <p>{message}</p>
          <Button
            size="sm"
            onClick={() => {
              void access.refetch();
            }}
          >
            Retry Team Git access
          </Button>
        </div>
      ) : null}
      {access.isPending ? <p>Loading Team Git access…</p> : null}
      {agents.length === 0 ? <p>No Agents in this Team yet.</p> : null}
      {access.data && (
        <div>
          {agentId === undefined ? (
            <SettingsSectionHead title="Agent access" />
          ) : null}
          <DataList density="compact" aria-label="Team Git Agent access">
            {rows}
          </DataList>
        </div>
      )}
    </section>
  );
}
