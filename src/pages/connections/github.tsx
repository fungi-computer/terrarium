import { SettingsSectionHead } from "@fungi.computer/tourtois/settings-item";
import type { SettingsAnswer } from "@fungi.computer/agar/settings";
import { connectionsActions } from "@fungi.computer/agar/settings/connections";
import { useSettings } from "../../settings.js";
import { failed } from "../shared/notice.js";
import {
  attemptQuery,
  repositoriesQuery,
  type Attempt,
  type Repositories,
} from "./queries.js";
import { connectorIds } from "./ids.js";
import { Sigil } from "@fungi.computer/sigils";
import { Alert } from "@fungi.computer/caps/components/alert";
import { Badge } from "@fungi.computer/caps/components/badge";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList, DataRow } from "@fungi.computer/caps/components/data-list";
import { ConfirmAction } from "@fungi.computer/caps/components/confirm-action";
import {
  SchemaForm,
  FormFields,
  field,
  useSchemaForm,
  useSchemaFormStatus,
  type SubmitResult,
} from "@fungi.computer/caps/form";
import { useSelector } from "@tanstack/react-form";
import * as z from "zod";
import { Input } from "@fungi.computer/caps/components/input";
import { Select } from "@fungi.computer/caps/components/select";
import { Status } from "@fungi.computer/caps/components/status";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
type Repository = Repositories["connections"][number]["repository"];

// GitHub's own owner/repository grammar; the Hub owner decides authorization.
const repositoryPattern =
  /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([\w.-]{1,100})$/;

const repositoryField = z
  .string()
  .trim()
  .regex(repositoryPattern, "Use the GitHub owner/name form.");

function connectionFields(
  computers: readonly { computerId: string; name: string }[],
  ready: boolean,
) {
  return z.object({
    // An untouched selection follows the first Computer even if the person
    // starts typing the repository before the Computers are loaded.
    computerId: z
      .string()
      .transform((value) =>
        value !== "" ? value : (computers[0]?.computerId ?? ""),
      )
      .pipe(z.string().min(1))
      .meta(
        field<string>({
          label: "Computer",
          kind: "select",
          render: (control) => (
            <Select
              id={control.id}
              name={control.name}
              aria-describedby={control["aria-describedby"]}
              aria-invalid={control["aria-invalid"]}
              value={
                control.value !== ""
                  ? control.value
                  : (computers[0]?.computerId ?? "")
              }
              disabled={!ready || control.disabled}
              onBlur={() => {
                control.onBlur();
              }}
              onChange={(event) => {
                control.onChange(event.currentTarget.value);
              }}
            >
              {computers.map((computer) => (
                <option key={computer.computerId} value={computer.computerId}>
                  {computer.name}
                </option>
              ))}
            </Select>
          ),
        }),
      ),
    repository: repositoryField.meta(
      field<string>({
        label: "Repository",
        help: "owner/name, for example octocat/Hello-World",
        render: (control) => (
          <Input
            id={control.id}
            name={control.name}
            aria-describedby={control["aria-describedby"]}
            aria-invalid={control["aria-invalid"]}
            value={control.value}
            placeholder="owner/name"
            autoComplete="off"
            spellCheck={false}
            disabled={control.disabled}
            onBlur={() => {
              control.onBlur();
            }}
            onChange={(event) => {
              control.onChange(event.currentTarget.value);
            }}
          />
        ),
      }),
    ),
  });
}
type Fields = z.input<ReturnType<typeof connectionFields>>;

const label = (repository: Repository) =>
  `${repository.owner}/${repository.name}`;

/** Computer-scoped GitHub access; custody and authorization remain in the Hub. */
export function ConnectorGitHub({
  onAddComputer,
}: {
  onAddComputer: () => void;
}) {
  const settings = useSettings();
  const cache = useQueryClient();
  const connections = useQuery(repositoriesQuery(settings));
  const computers = connections.data?.computers;
  const names = new Map(
    (computers ?? []).map((computer) => [computer.computerId, computer.name]),
  );
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const schema = useMemo(
    () => connectionFields(computers ?? [], computers !== undefined),
    [computers],
  );
  const model = useSchemaForm({
    schema,
    defaultValues: {
      computerId: "",
      repository: "",
    },
    onSubmit: connect,
  });
  const { submitting: busy } = useSchemaFormStatus(model);
  const values = useSelector(model.form.store, (state) => state.values);
  const valid = schema.safeParse(values).success;

  const refresh = useCallback(
    () =>
      cache.invalidateQueries({
        queryKey: repositoriesQuery(settings).queryKey,
      }),
    [cache, settings],
  );

  // Query owns the request lifetime: interval ticks and Check again share one
  // in-flight request, and leaving this attempt aborts its reconciliation.
  const reconciliation = useQuery(attemptQuery(settings, attempt));
  useEffect(() => {
    if (attempt === null) return;
    if (reconciliation.isError) {
      setError(
        failed("Couldn't check the GitHub connection", reconciliation.error),
      );
      setAttempt(null);
    } else if (reconciliation.data?.status === "completed") {
      setAttempt(null);
      setMessage(`Connected ${label(attempt.repository)}.`);
      void refresh();
    }
  }, [
    attempt,
    reconciliation.data,
    reconciliation.isError,
    reconciliation.error,
    refresh,
  ]);

  async function connect(
    value: z.output<typeof schema>,
    raw: Fields,
  ): Promise<SubmitResult<Fields>> {
    setError("");
    setMessage("");
    const [owner = "", name = ""] = value.repository.split("/");
    const command = {
      requestId: connectorIds.request.generate(),
      computerId: value.computerId,
      repository: { owner, name },
    };
    const what = "Couldn't connect the repository";
    let answer: SettingsAnswer;
    try {
      answer = await settings.ask(
        connectionsActions.connectRepository,
        command,
      );
    } catch (cause) {
      return { kind: "refused", error: failed(what, cause) };
    }
    if (answer.outcome === "cancelled") return { kind: "refused" };
    if (answer.outcome !== "done") {
      const reason = failed(what, new Error(answer.reason));
      return "code" in answer && answer.code === "denied"
        ? { kind: "refused", fields: { computerId: reason } }
        : { kind: "refused", error: reason };
    }
    if (
      connectionsActions.checkRepository.output.parse(answer.result).status ===
      "completed"
    ) {
      setMessage(`Connected ${label(command.repository)}.`);
      await refresh();
      return { kind: "saved", values: raw };
    }
    setAttempt(command);
    return { kind: "saved", values: { ...raw, repository: "" } };
  }

  const list = connections.data;
  const resumable = (list?.pending ?? []).filter(
    (row) => row.requestId !== attempt?.requestId,
  );
  return (
    <section className="grid gap-xl" aria-label="GitHub connector">
      <DataList>
        <DataRow>
          <span className="size-7 shrink-0">
            <Sigil name="connected" />
          </span>
          <div>
            <SettingsSectionHead title="GitHub" />
            <p>
              Let one Computer use one GitHub repository with your own GitHub
              rights: it can push only if you can. Other members and Agents on
              that Computer use the same connection.
            </p>
          </div>
        </DataRow>
      </DataList>
      <div className="grid gap-md">
        {computers?.length === 0 ? (
          <Alert
            tone="info"
            description="Create a Computer first, then connect a repository to it."
            action={
              <Button size="xs" variant="outline" onClick={onAddComputer}>
                Set up a Computer
              </Button>
            }
          />
        ) : null}
        <SchemaForm
          aria-label="Connect GitHub"
          model={model}
          onSubmitCapture={() => {
            // A refused Computer can be tried again as it stands.
            model.form.setFieldValue("computerId", values.computerId);
          }}
          footer={null}
        >
          <div className="grid gap-md">
            <FormFields model={model} />
            <div>
              <Button
                type="submit"
                disabled={busy || !valid || attempt !== null}
                loading={busy}
                loadingLabel="Opening GitHub…"
              >
                Connect GitHub
              </Button>
            </div>
          </div>
        </SchemaForm>
        {attempt ? (
          <Alert
            tone="info"
            role="status"
            title={
              <Status
                motion="pulse"
                tone="info"
                label={`Waiting for GitHub: ${label(attempt.repository)} on ${
                  names.get(attempt.computerId) ?? "Computer"
                }`}
              />
            }
            description="Sign in at GitHub with an account that can open this repository. If the Fungi GitHub App isn't on it yet, GitHub asks you to add it. This page updates when GitHub confirms."
          >
            <div className="mt-sm flex flex-wrap gap-sm">
              <Button
                variant="outline"
                onClick={() => {
                  void reconciliation.refetch({ cancelRefetch: false });
                }}
              >
                Check again
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setAttempt(null);
                }}
              >
                Stop waiting
              </Button>
            </div>
          </Alert>
        ) : null}
        {message ? <p role="status">{message}</p> : null}
        {error || model.error ? (
          <Alert tone="error">{error || model.error}</Alert>
        ) : null}
      </div>
      <section className="grid gap-md" aria-label="Connected repositories">
        <SettingsSectionHead title="Connected repositories" />
        {connections.isPending ? (
          <p role="status">Loading connections…</p>
        ) : null}
        {connections.isError ? (
          <Alert tone="error">
            <div className="grid gap-sm">
              <p>
                {failed("Couldn't load GitHub connections", connections.error)}
              </p>
              <div>
                <Button
                  variant="outline"
                  onClick={() => void connections.refetch()}
                >
                  Retry
                </Button>
              </div>
            </div>
          </Alert>
        ) : null}
        {list?.connections.length === 0 && resumable.length === 0 ? (
          <p>No repositories are connected yet.</p>
        ) : null}
        {list && (list.connections.length > 0 || resumable.length > 0) ? (
          <DataList aria-label="GitHub connections">
            {resumable.map((row) => (
              <DataRow
                key={row.requestId}
                className="tourtois-github-connection-row"
              >
                <Status motion="pulse" tone="info" />
                <div className="grid gap-xs">
                  <strong>{label(row.repository)}</strong>
                  <span>
                    {names.get(row.computerId) ?? "Computer"} · waiting for
                    GitHub
                  </span>
                </div>
                <Button
                  className="tourtois-github-connection-controls"
                  variant="outline"
                  disabled={attempt !== null}
                  onClick={() => {
                    setAttempt(row);
                  }}
                >
                  Resume
                </Button>
              </DataRow>
            ))}
            {list.connections.map((row) => (
              <ConnectionRow
                key={row.connectionId}
                row={row}
                computerName={names.get(row.computerId) ?? "Computer"}
                you={row.yours}
                onDisconnected={async () => {
                  setMessage(`Disconnected ${label(row.repository)}.`);
                  await refresh();
                }}
              />
            ))}
          </DataList>
        ) : null}
      </section>
    </section>
  );
}

function ConnectionRow({
  row,
  computerName,
  you,
  onDisconnected,
}: {
  row: Repositories["connections"][number];
  computerName: string;
  you: boolean;
  onDisconnected: () => Promise<void>;
}) {
  const settings = useSettings();
  const [error, setError] = useState("");
  const reconnect = row.state === "reconnect_required";
  // One request id per intent: a retry replays the same disconnect receipt.
  const requestId = useRef(connectorIds.request.generate());
  async function disconnect() {
    setError("");
    try {
      await settings.run(connectionsActions.disconnectRepository, {
        computerId: row.computerId,
        requestId: requestId.current,
        connectionId: row.connectionId,
      });
      await onDisconnected();
    } catch (cause) {
      setError(failed("Couldn't disconnect the repository", cause));
      throw cause;
    }
  }
  return (
    <DataRow className="tourtois-github-connection-row">
      <Status tone={reconnect ? "warning" : "success"} />
      <div className="grid gap-xs">
        <strong>{label(row.repository)}</strong>
        <span>
          {computerName} · connected by {you ? "you" : "a Team member"}
        </span>
        <span>
          {reconnect ? (
            <Badge tone="warning" size="sm" variant="quiet">
              GitHub access ended. Connect this repository again.
            </Badge>
          ) : (
            <Badge tone="neutral" size="sm" variant="quiet">
              {row.access === "push"
                ? "Clone, fetch and push"
                : "Clone and fetch"}
            </Badge>
          )}
        </span>
      </div>
      <div className="tourtois-github-connection-controls">
        <ConfirmAction
          mode="hold"
          label="Disconnect"
          confirmLabel="Hold to disconnect"
          onConfirm={disconnect}
          error={error}
        />
      </div>
    </DataRow>
  );
}
