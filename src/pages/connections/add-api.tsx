import { SettingsRefusal } from "@fungi.computer/agar/settings";
import {
  apiSchema,
  apiSignInSchema,
  connectionsActions,
} from "@fungi.computer/agar/settings/connections";
import { useSettings, type Settings } from "../../settings.js";
import { failed } from "../shared/notice.js";
import type { AgentName, ApiPreview } from "./queries.js";
import { SectionHeading } from "@fungi.computer/caps/blocks/section-heading";
import { ActionRow } from "@fungi.computer/caps/components/action-row";
import { ChevronLeft } from "lucide-react";
import { connectorIds } from "./ids.js";
import { useSettingsLeaveGuard } from "@fungi.computer/tourtois/settings-leave-guard";
import { ConnectorOperations } from "./operations.js";
import { ConnectorAccessRow } from "./access-row.js";
import { Loader } from "@fungi.computer/caps/components/loader";
import { VisuallyHidden } from "@fungi.computer/caps/components/visually-hidden";
import * as z from "zod";
import {
  InputGroup,
  InputGroupAddon,
} from "@fungi.computer/caps/components/input-group";
import { Sigil } from "@fungi.computer/sigils";
import { Disclosure } from "@fungi.computer/caps/components/disclosure";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { Select } from "@fungi.computer/caps/components/select";
import { useMutation } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-form";
import {
  SchemaForm,
  FormFields,
  field,
  useSchemaForm,
  type SchemaFormModel,
  fieldError,
} from "@fungi.computer/caps/form";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert } from "@fungi.computer/caps/components/alert";
import { Button } from "@fungi.computer/caps/components/button";
import {
  Field,
  FieldSet,
  FormFooter,
} from "@fungi.computer/caps/components/field";
import { Input } from "@fungi.computer/caps/components/input";
import { Textarea } from "@fungi.computer/caps/components/textarea";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@fungi.computer/caps/components/tabs";

/** A spec over the 2 MB source bound, refused before any request. */
class SpecTooLargeError extends Error {
  constructor() {
    super("The spec is larger than 2 MB.");
    this.name = "SpecTooLargeError";
  }
}

type Api = z.output<typeof apiSchema>;
type SignIn = z.output<typeof apiSignInSchema> | { kind: "none" };

/** Why an API was not added, and whether it may have been stored after all. */
class AddFailure extends Error {
  readonly kind: "name-taken" | "refused" | "uncertain";
  constructor(kind: AddFailure["kind"], message: string, cause?: unknown) {
    super(message, { cause });
    this.name = "AddFailure";
    this.kind = kind;
  }
}
const nameTaken = "This binding name is already used. Choose another name.";
const ownersOnly = "Only a Team owner can add Connectors.";
const notSaved = "The Connector could not be saved";

/** Add it; a key, token or sign-in is taken by the host's own window. Null when the person stopped there. */
async function addApi(
  { run, ask }: Pick<Settings, "run" | "ask">,
  api: Api,
  auth: SignIn,
): Promise<{ connectorId: string } | null> {
  if (auth.kind === "none")
    try {
      return await run(connectionsActions.addApi, api);
    } catch (cause) {
      const message = failed(notSaved, cause);
      if (!(cause instanceof SettingsRefusal) || cause.status >= 500)
        throw new AddFailure("uncertain", message, cause);
      throw cause.status === 409
        ? new AddFailure("name-taken", nameTaken, cause)
        : new AddFailure(
            "refused",
            cause.status === 403 ? ownersOnly : message,
            cause,
          );
    }
  const answer = await ask(connectionsActions.addSignedInApi, { ...api, auth });
  switch (answer.outcome) {
    case "done":
      return connectionsActions.addApi.output.parse(answer.result);
    case "cancelled":
      return null;
    case "refused":
      throw answer.code === "name_taken"
        ? new AddFailure("name-taken", nameTaken)
        : new AddFailure("refused", failed(notSaved, new Error(answer.reason)));
    case "unconfirmed":
      throw new AddFailure(
        "uncertain",
        failed(notSaved, new Error(answer.reason)),
      );
  }
}

const intakeSchema = apiSchema.extend({
  auth: z.union([z.strictObject({ kind: z.literal("none") }), apiSignInSchema]),
});
const formAuthKind = z.enum([
  "none",
  "api_key_header",
  "api_key_query",
  "bearer",
  "oauth",
]);

function connectorFormSchema(oauthProviders: readonly string[]) {
  const tokenOptions = {
    none: "None",
    api_key_header: "API key (header)",
    api_key_query: "API key (query)",
    bearer: "Bearer token",
  };
  const authOptions =
    oauthProviders.length > 0
      ? { ...tokenOptions, oauth: "Sign in with a provider" }
      : tokenOptions;
  return z.object({
    url: z.string().meta(field({ label: "Spec URL", kind: "url" })),
    source: z.string().meta(field({ label: "OpenAPI spec", kind: "textarea" })),
    specFile: z.array(z.file()).meta(
      field({
        label: "Spec file",
        kind: "file",
        accept: ".json,.yaml,.yml",
        maxBytes: 2 * 1024 * 1024,
      }),
    ),
    label: z
      .string()
      .max(80)
      .meta(field({ label: "Name", layout: "row", maxLength: 80 })),
    baseUrl: z
      .string()
      .meta(field({ label: "Server", kind: "url", layout: "row" })),
    authKind: formAuthKind.meta(
      field({
        label: "Authentication",
        kind: "select",
        options: authOptions,
      }),
    ),
    authProvider: z.string().meta(
      field({
        label: "Provider",
        kind: "select",
        options: Object.fromEntries(oauthProviders.map((id) => [id, id])),
        when: (values) => values.authKind === "oauth",
      }),
    ),
    authParam: z
      .string()
      .max(128)
      .meta(
        field({
          label: "Credential parameter",
          layout: "row",
          maxLength: 128,
          when: (values) =>
            values.authKind === "api_key_header" ||
            values.authKind === "api_key_query",
        }),
      ),
    bindingName: z
      .string()
      .max(75)
      .meta(
        field<string>({
          label: "Binding",
          maxLength: 75,
          render: (props) => (
            <InputGroup>
              <InputGroupAddon>env.</InputGroupAddon>
              <Input
                id={props.id}
                name={props.name}
                value={props.value}
                maxLength={75}
                disabled={props.disabled}
                onBlur={props.onBlur}
                aria-describedby={props["aria-describedby"]}
                aria-invalid={props["aria-invalid"]}
                onChange={(event) => {
                  props.onChange(event.currentTarget.value);
                }}
              />
            </InputGroup>
          ),
        }),
      ),
  });
}

const connectorDefaults: z.input<ReturnType<typeof connectorFormSchema>> = {
  authProvider: "",
  url: "",
  source: "",
  specFile: [],
  label: "",
  baseUrl: "",
  authKind: "none",
  authParam: "",
  bindingName: "",
};

function ConnectionRow({
  model,
  name,
  label,
  groupLabel,
  details,
  controls,
}: {
  model: SchemaFormModel<z.input<ReturnType<typeof connectorFormSchema>>>;
  name: "label" | "baseUrl" | "authKind" | "authProvider" | "authParam";
  label: string;
  groupLabel: string;
  details?: ReactNode;
  controls: (error: string | undefined, onBlur: () => void) => ReactNode;
}) {
  return (
    <model.form.Field name={name}>
      {(bound) => {
        const error =
          bound.state.meta.isBlurred || model.form.state.submissionAttempts > 0
            ? fieldError(bound.state.meta)
            : undefined;
        return (
          <ConnectorAccessRow
            label={label}
            groupLabel={groupLabel}
            details={details}
            status={error ?? null}
            controls={controls(error, bound.handleBlur)}
          />
        );
      }}
    </model.form.Field>
  );
}

/** Owner intake uses the admitted Hub preview, never a browser fetch of the spec. */
export function ConnectorAdd({
  isOwner,
  onCancel,
  onSaved,
  agents,
  agentUse,
  agentsLoading = false,
  agentsFailure,
  oauthProviders = [],
}: {
  agents: readonly AgentName[];
  /** What Agents may do with a connection here; absent when nothing limits it. */
  agentUse?: "off" | "read-only" | undefined;
  agentsLoading?: boolean;
  /** Why the Team's Agents could not be loaded; absent when they loaded. */
  agentsFailure?: Error | null;
  /** Providers the operator registered an app with; none means no sign-in option. */
  oauthProviders?: readonly string[];
  isOwner: boolean;
  onCancel: () => void;
  onSaved: (connector: { connectorId: string }) => void;
}) {
  const settings = useSettings();
  const [more, setMore] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<ApiPreview | null>(null);
  // Hub's program (Workers and DOM types) does not infer the spec File field;
  // name the form's raw and parsed types instead.
  const model = useSchemaForm<
    typeof connectorDefaults,
    z.output<ReturnType<typeof connectorFormSchema>>
  >({
    schema: connectorFormSchema(oauthProviders),
    defaultValues: connectorDefaults,
    onSubmit: async (_value, raw) => {
      if (!ready || submitting.current) return;
      const fingerprint = JSON.stringify(intake.data);
      if (attempt.current?.fingerprint !== fingerprint)
        attempt.current = {
          fingerprint,
          requestId: connectorIds.request.generate(),
        };
      submitting.current = true;
      const { auth, ...input } = intake.data;
      try {
        const added = await save.mutateAsync({
          auth,
          api: { ...input, requestId: attempt.current.requestId },
        });
        return { kind: added === null ? "refused" : "saved", values: raw };
      } catch (cause) {
        return cause instanceof AddFailure && cause.kind === "name-taken"
          ? { kind: "refused", fields: { bindingName: cause.message } }
          : {
              kind: "refused",
              error:
                cause instanceof AddFailure
                  ? cause.message
                  : failed(notSaved, cause),
            };
      }
    },
  });
  const {
    source,
    url,
    authKind,
    authParam,
    authProvider,
    label,
    bindingName,
    baseUrl,
    specFile,
  } = useSelector(model.form.store, (state) => state.values);
  const setSource = (value: string) => {
    model.form.setFieldValue("source", value);
  };
  const setLabel = (value: string) => {
    model.form.setFieldValue("label", value);
  };
  const setBindingName = (value: string) => {
    model.form.setFieldValue("bindingName", value);
  };
  const setBaseUrl = (value: string) => {
    model.form.setFieldValue("baseUrl", value);
  };
  const setAuthKind = (value: z.output<typeof formAuthKind>) => {
    model.form.setFieldValue("authKind", value);
  };
  const setAuthProvider = (value: string) => {
    model.form.setFieldValue("authProvider", value);
  };
  const setAuthParam = (value: string) => {
    model.form.setFieldValue("authParam", value);
  };
  const previewSource = useRef<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );
  const read = useMutation({
    mutationFn: async (
      input:
        | { kind: "url"; url: string }
        | { kind: "source"; source: string }
        | { kind: "file"; file: File },
    ) => {
      controller.current?.abort();
      const abort = new AbortController();
      controller.current = abort;
      if (input.kind === "url")
        return settings.run(
          connectionsActions.previewApi,
          { from: "url", url: input.url },
          { signal: abort.signal },
        );
      if (input.kind === "file" && input.file.size > 2 * 1024 * 1024)
        throw new SpecTooLargeError();
      const source =
        input.kind === "file" ? await input.file.text() : input.source;
      if (new TextEncoder().encode(source).byteLength > 2 * 1024 * 1024)
        throw new SpecTooLargeError();
      return settings.run(
        connectionsActions.previewApi,
        { from: "text", source },
        { signal: abort.signal },
      );
    },
    onMutate: () => {
      setPreview(null);
    },
    onSuccess: (result, input) => {
      if (input.kind !== "file") model.form.setFieldValue("specFile", []);
      previewSource.current = result.source;
      setSource(result.source);
      setPreview(result.preview);
      setLabel(result.preview.title);
      setBindingName(
        result.preview.title
          .toUpperCase()
          .replace(/[^A-Z0-9_]/gu, "_")
          .replace(/^[^A-Z]+/u, "")
          .slice(0, 75),
      );
      setBaseUrl(result.preview.servers[0] ?? "");
      const hint = result.preview.authHints.find(
        (item) =>
          item.kind === "api_key_header" ||
          item.kind === "api_key_query" ||
          item.kind === "bearer",
      );
      setAuthKind(hint ? formAuthKind.parse(hint.kind) : "none");
      setAuthParam(hint?.name ?? "");
      setSelected(
        result.preview.operations
          .filter((op) => op.status === "supported" && op.effect === "read")
          .map((op) => JSON.stringify([op.method, op.path])),
      );
    },
  });
  const readFile = read.mutate;
  useEffect(() => {
    const file = specFile[0];
    if (file) readFile({ kind: "file", file });
  }, [specFile, readFile]);
  useEffect(() => {
    if (source !== previewSource.current) setPreview(null);
  }, [source]);
  const [agentLevels, setAgentLevels] = useState<
    Record<string, "none" | "read" | "write">
  >({});
  const [created, setCreated] = useState<{ connectorId: string } | null>(null);
  const [accessFailures, setAccessFailures] = useState<string[]>([]);
  const submitting = useRef(false);
  const attempt = useRef<{ fingerprint: string; requestId: string } | null>(
    null,
  );
  const save = useMutation({
    mutationFn: async ({ api, auth }: { api: Api; auth: SignIn }) => {
      const receipt = await addApi(settings, api, auth);
      if (receipt === null) return null;
      const failures: string[] = [];
      for (const agent of agents) {
        const level = agentLevels[agent.agentId] ?? "none";
        if (level === "none") continue;
        const failure = await settings
          .run(connectionsActions.attach, {
            agentId: agent.agentId,
            attachmentId: connectorIds.attachment.generate(),
            requestId: connectorIds.request.generate(),
            target: { kind: "openapi", connectorId: receipt.connectorId },
            level,
            computerId: null,
            expectedVersion: 0,
          })
          .then(
            () => null,
            (cause: unknown) => {
              console.error("OpenAPI Connector Agent grant refused", cause);
              return cause instanceof SettingsRefusal && cause.status === 503
                ? `OpenAPI Agent access isn't enabled in this environment. No access was granted to ${agent.name}.`
                : `Access was not granted to ${agent.name}. Review it on the saved Connector.`;
            },
          );
        if (failure !== null) failures.push(failure);
      }
      return { receipt, failures };
    },
    onSuccess: (added) => {
      if (added === null) return;
      attempt.current = null;
      setCreated(added.receipt);
      setAccessFailures(added.failures);
      if (!added.failures.length) onSaved(added.receipt);
    },
    onSettled: () => {
      submitting.current = false;
    },
  });
  const intake = intakeSchema.safeParse({
    requestId: "pending",
    label,
    bindingName,
    baseUrl,
    source,
    selected:
      preview?.operations
        .filter(
          (op) =>
            op.status === "supported" &&
            selected.includes(JSON.stringify([op.method, op.path])),
        )
        .map((op) => ({ method: op.method, path: op.path })) ?? [],
    auth:
      authKind === "none"
        ? { kind: "none" }
        : authKind === "oauth"
          ? { kind: "oauth", provider: authProvider }
          : authKind === "bearer"
            ? { kind: "bearer" }
            : { kind: authKind, param: authParam },
  });
  const ready =
    preview !== null && intake.success && !read.isPending && created === null;
  const saveFailure = save.error?.message ?? null;
  const uncertain =
    save.error instanceof AddFailure &&
    save.error.kind === "uncertain" &&
    attempt.current !== null;
  useSettingsLeaveGuard(() =>
    save.isPending
      ? "pending"
      : uncertain
        ? "uncertain"
        : created
          ? "clean"
          : source || url
            ? "dirty"
            : "clean",
  );
  const failure =
    read.error instanceof SettingsRefusal
      ? read.error.code === "redirected"
        ? read.error.message
        : read.error.status === 403
          ? ownersOnly
          : read.error.status === 400
            ? "Use an OpenAPI 3 JSON or YAML document."
            : failed("The spec could not be read", read.error)
      : read.error instanceof SpecTooLargeError
        ? read.error.message
        : read.error
          ? failed("The spec could not be read", read.error)
          : null;
  if (!isOwner)
    return <Alert tone="info">Only a Team owner can add Connectors.</Alert>;
  return (
    <SchemaForm model={model} footer={null} aria-label="Add connector">
      <ActionRow
        type="button"
        density="compact"
        label="Connectors"
        icon={<ChevronLeft aria-hidden="true" />}
        disabled={save.isPending || uncertain}
        onClick={onCancel}
      />
      <SectionHeading>Add connector</SectionHeading>
      <FieldSet
        legend="Spec"
        disabled={read.isPending || save.isPending || created !== null}
      >
        <Tabs defaultValue="url">
          <TabsList variant="segmented" aria-label="Spec source">
            <TabsTrigger value="url">URL</TabsTrigger>
            <TabsTrigger value="upload">Upload</TabsTrigger>
            <TabsTrigger value="paste">Paste</TabsTrigger>
          </TabsList>
          <TabsContent value="url">
            <Field label="Spec URL">
              <Input
                name="url"
                value={url}
                onChange={(event) => {
                  model.form.setFieldValue("url", event.currentTarget.value);
                }}
              />
            </Field>
            <Button
              variant="secondary"
              type="button"
              loading={read.isPending}
              disabled={!url}
              onClick={() => {
                read.mutate({ kind: "url", url });
              }}
              loadingLabel="Reading spec…"
            >
              Read spec
            </Button>
          </TabsContent>
          <TabsContent value="upload">
            <Field label="Spec file" description={specFile[0]?.name ?? null}>
              <Button
                variant="secondary"
                type="button"
                onClick={() => fileInput.current?.click()}
              >
                Choose file…
              </Button>
            </Field>
            <VisuallyHidden asChild>
              <input
                ref={fileInput}
                aria-label="Choose OpenAPI spec file"
                type="file"
                accept=".json,.yaml,.yml"
                onChange={(event) => {
                  model.form.setFieldValue(
                    "specFile",
                    Array.from(event.currentTarget.files ?? []),
                  );
                }}
              />
            </VisuallyHidden>
          </TabsContent>
          <TabsContent value="paste">
            <Field label="OpenAPI spec">
              <Textarea
                value={source}
                onChange={(event) => {
                  setSource(event.currentTarget.value);
                  setPreview(null);
                }}
              />
            </Field>
            <Button
              variant="secondary"
              type="button"
              loading={read.isPending}
              disabled={!source}
              onClick={() => {
                read.mutate({ kind: "source", source });
              }}
              loadingLabel="Reading spec…"
            >
              Read spec
            </Button>
          </TabsContent>
        </Tabs>
        {read.isPending ? (
          <Loader variant="line" label="Reading OpenAPI spec" size="sm" />
        ) : null}
        {failure ? <Alert tone="warning">{failure}</Alert> : null}
        {preview ? (
          <p role="status">
            {preview.title} · OpenAPI {preview.version} ·{" "}
            {preview.operations.length} operations
          </p>
        ) : null}
      </FieldSet>
      {preview ? (
        <>
          <FieldSet
            legend="Connection"
            disabled={save.isPending || created !== null}
          >
            <DataList density="compact">
              <ConnectionRow
                model={model}
                name="label"
                label="Name"
                groupLabel="Connector name"
                controls={(error, onBlur) => (
                  <Input
                    onBlur={onBlur}
                    name="label"
                    aria-label="Name"
                    aria-invalid={error !== undefined}
                    value={label}
                    maxLength={80}
                    onChange={(event) => {
                      setLabel(event.currentTarget.value);
                    }}
                  />
                )}
              />
              <ConnectionRow
                model={model}
                name="baseUrl"
                label="Server"
                groupLabel="Connector server"
                controls={(error, onBlur) =>
                  preview.servers.length ? (
                    <Select
                      onBlur={onBlur}
                      aria-label="Server"
                      aria-invalid={error !== undefined}
                      value={baseUrl}
                      onChange={(event) => {
                        setBaseUrl(event.currentTarget.value);
                      }}
                    >
                      {preview.servers.map((server) => (
                        <option key={server} value={server}>
                          {server}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input
                      onBlur={onBlur}
                      aria-label="Server"
                      aria-invalid={error !== undefined}
                      value={baseUrl}
                      placeholder="https://api.example/v1"
                      onChange={(event) => {
                        setBaseUrl(event.currentTarget.value);
                      }}
                    />
                  )
                }
              />
              <ConnectionRow
                model={model}
                name="authKind"
                label="Authentication"
                groupLabel="Connector authentication"
                details={
                  authKind === "none" || authKind === "oauth" ? null : (
                    <p>
                      You&apos;re asked for the{" "}
                      {authKind === "bearer" ? "token" : "key"} when you add it.
                    </p>
                  )
                }
                controls={(error, onBlur) => (
                  <Select
                    onBlur={onBlur}
                    aria-label="Authentication"
                    aria-invalid={error !== undefined}
                    value={authKind}
                    onChange={(event) => {
                      const next = formAuthKind.parse(
                        event.currentTarget.value,
                      );
                      setAuthKind(next);
                      if (next === "oauth")
                        setAuthProvider(oauthProviders[0] ?? "");
                    }}
                  >
                    <option value="none">None</option>
                    <option value="api_key_header">API key (header)</option>
                    <option value="api_key_query">API key (query)</option>
                    <option value="bearer">Bearer token</option>
                    {oauthProviders.length > 0 ? (
                      <option value="oauth">Sign in with a provider</option>
                    ) : null}
                  </Select>
                )}
              />
              {authKind === "oauth" ? (
                <ConnectionRow
                  model={model}
                  name="authProvider"
                  label="Provider"
                  groupLabel="Sign-in provider"
                  details={<p>You sign in at the provider in a new tab.</p>}
                  controls={(error, onBlur) => (
                    <Select
                      onBlur={onBlur}
                      aria-label="Provider"
                      aria-invalid={error !== undefined}
                      value={authProvider}
                      onChange={(event) => {
                        setAuthProvider(event.currentTarget.value);
                      }}
                    >
                      {oauthProviders.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </Select>
                  )}
                />
              ) : null}
              {authKind === "api_key_header" || authKind === "api_key_query" ? (
                <ConnectionRow
                  model={model}
                  name="authParam"
                  label={
                    authKind === "api_key_header" ? "Header" : "Query parameter"
                  }
                  groupLabel="Credential parameter"
                  controls={(error, onBlur) => (
                    <Input
                      onBlur={onBlur}
                      name="authParam"
                      aria-label={
                        authKind === "api_key_header"
                          ? "Header"
                          : "Query parameter"
                      }
                      aria-invalid={error !== undefined}
                      value={authParam}
                      maxLength={128}
                      onChange={(event) => {
                        setAuthParam(event.currentTarget.value);
                      }}
                    />
                  )}
                />
              ) : null}
            </DataList>
            <Disclosure
              summary="More…"
              size="row"
              open={more}
              onOpenChange={setMore}
            >
              <FormFields
                model={model}
                names={["bindingName"]}
                disabled={save.isPending || created !== null}
              />
              <p>
                {bindingName
                  ? `Agents call env.${bindingName}.`
                  : "Choose a name for the Connector."}
              </p>
            </Disclosure>
          </FieldSet>
          <ConnectorOperations
            preview={preview}
            selected={selected}
            setSelected={setSelected}
            disabled={save.isPending || created !== null}
          />
          <FieldSet legend="Test">
            <p>
              Add the Connector to test its saved operations and credentials.
            </p>
          </FieldSet>
          <FieldSet legend="Agents">
            {agentUse === "off" ? (
              <p>Agents cannot use connections yet.</p>
            ) : (
              <>
                {agentUse === "read-only" ? (
                  <p>Connections are read-only for now.</p>
                ) : null}
                {agentsLoading ? <p>Loading Agents…</p> : null}
                {agentsFailure ? (
                  <p>
                    {failed("Agents could not be loaded", agentsFailure)} You
                    can grant access on the saved Connector.
                  </p>
                ) : null}
                {!agentsLoading && !agentsFailure && !agents.length ? (
                  <p>No Agents in this Team yet. You can grant access later.</p>
                ) : null}
                <DataList density="compact" aria-label="Connector Agent access">
                  {agents.map((agent) => (
                    <ConnectorAccessRow
                      key={agent.agentId}
                      label={agent.name}
                      icon={<Sigil name="agent" />}
                      groupLabel={agent.name}
                      controls={
                        <Select
                          aria-label={`${agent.name} Connector access`}
                          value={agentLevels[agent.agentId] ?? "none"}
                          onChange={(event) => {
                            const level = z
                              .enum(["none", "read", "write"])
                              .parse(event.currentTarget.value);
                            setAgentLevels((current) => ({
                              ...current,
                              [agent.agentId]: level,
                            }));
                          }}
                        >
                          <option value="none">No access</option>
                          <option value="read">Read</option>
                          {agentUse === undefined &&
                          preview.operations.some(
                            (op) =>
                              op.status === "supported" &&
                              op.effect === "write" &&
                              selected.includes(
                                JSON.stringify([op.method, op.path]),
                              ),
                          ) ? (
                            <option value="write">Read + write</option>
                          ) : null}
                        </Select>
                      }
                    />
                  ))}
                </DataList>
              </>
            )}
          </FieldSet>
        </>
      ) : null}
      {accessFailures.map((failure) => (
        <Alert key={failure} tone="warning">
          {failure}
        </Alert>
      ))}
      {saveFailure ? <Alert tone="warning">{saveFailure}</Alert> : null}
      <FormFooter
        status={
          <p className="font-sans">
            {save.isPending
              ? "Saving Connector…"
              : created
                ? "Connector saved. Review the access refusals above."
                : ready
                  ? "Ready to add."
                  : preview
                    ? "Complete the fields above."
                    : "Read a spec first."}
          </p>
        }
      >
        <Button
          type="button"
          variant="ghost"
          disabled={save.isPending || uncertain || created !== null}
          onClick={onCancel}
        >
          Cancel
        </Button>
        {created ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              onSaved(created);
            }}
          >
            Open Connector
          </Button>
        ) : null}
        <Button
          type="submit"
          variant="primary"
          disabled={!ready || save.isPending}
          loading={save.isPending}
        >
          Add connector
        </Button>
      </FormFooter>
    </SchemaForm>
  );
}
