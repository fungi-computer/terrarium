import { vaultActions } from "@fungi.computer/agar/settings/vault";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { DropdownMenuItem } from "@fungi.computer/caps/components/dropdown-menu";
import { Status } from "@fungi.computer/caps/components/status";
import { Sigil } from "@fungi.computer/sigils";
import { SettingsConfirm } from "@fungi.computer/tourtois/settings-confirm";
import {
  SettingsEmpty,
  SettingsGroup,
  SettingsPageHead,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import type { VaultTarget } from "@fungi.computer/tourtois/settings-sections";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { notice } from "../shared/notice.js";
import { RowActions } from "../shared/row-actions.js";
import { useQuestion } from "../shared/use-question.js";
import { AgentModels } from "./agent-models.js";
import { CredentialRow, Unprotected, Usage } from "./credentials.js";
import { ImageModels } from "./image-models.js";
import {
  agentModelsQuery,
  modelKeyUsageQuery,
  vaultQuery,
  type Vault,
} from "./queries.js";
import { TeamDefault } from "./team-default.js";

type ModelKey = Vault["modelKeys"][number];
type Kind = "model-key" | "connection";

const dateText = (at: number) =>
  new Date(at).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

const missing = ({ coverage }: Vault) =>
  coverage.state === "incomplete" ? coverage.missing : [];
const unprotected = (vault: Vault, kind: Kind, id: string) =>
  missing(vault).some((item) => item.kind === kind && item.id === id);

/**
 * Every stored key and credential, with each use from the audit. Values are
 * typed in the host's own window, so this page never holds one.
 */
export function ModelKeys({ target }: { target: VaultTarget }) {
  const settings = useSettings();
  const vault = useQuery(vaultQuery(settings));
  const count = vault.data === undefined ? 0 : missing(vault.data).length;
  return (
    <section
      className="tourtois-settings-stack tourtois-vault"
      aria-label="Vault"
    >
      <SettingsPageHead
        title="Model keys"
        intro="The keys your Agents use. A key's value is never shown here."
      />
      {vault.data === undefined ? (
        <LoadState name="Your keys" query={vault} />
      ) : (
        <>
          {count > 0 ? (
            <div role="status" className="tourtois-vault-coverage">
              <Status glyph="dot" tone="warning" size="compact" />
              <p>
                {count === 1 ? "1 value was" : `${String(count)} values were`}{" "}
                stored before transcripts were scrubbed. Replace{" "}
                {count === 1 ? "it" : "each one"} to protect it.
              </p>
            </div>
          ) : null}
          <ProviderKeys vault={vault.data} focus={target === "model"} />
          <Secrets vault={vault.data} />
          <SettingsGroup
            title="Connection credentials"
            note="Values your Connections signed in with or were given. Rotate or revoke them here."
          >
            <Credentials
              vault={vault.data}
              label="Connection credentials"
              empty="No Connection holds a credential yet."
              credentials={vault.data.credentials.filter(
                ({ kind }) => kind !== "secret",
              )}
            />
          </SettingsGroup>
          {settings.offers(vaultActions.agentModels) ? (
            <AgentModels vault={vault.data} />
          ) : null}
          {settings.offers(vaultActions.chooseTeamDefault) ? (
            <TeamDefault keys={vault.data.modelKeys} />
          ) : null}
          {vault.data.images === "missing" ? (
            <ImageModels focus={target === "media"} />
          ) : null}
        </>
      )}
    </section>
  );
}

function useReload() {
  const settings = useSettings();
  const client = useQueryClient();
  return () =>
    client.invalidateQueries({ queryKey: vaultQuery(settings).queryKey });
}

function ProviderKeys({ vault, focus }: { vault: Vault; focus: boolean }) {
  const settings = useSettings();
  const reload = useReload();
  const afterwards = { onSettled: () => void reload() };
  const [removing, setRemoving] = useState<ModelKey | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const add = useQuestion(vaultActions.addModelKey, {
    done: "The model key was checked and stored.",
    failed: "The model key could not be stored",
  });
  const replace = useQuestion(vaultActions.replaceModelKey, {
    done: "The model key now uses the new value.",
    failed: "The model key could not be replaced",
  });
  const remove = useMutation({
    mutationFn: ({ keyId }: ModelKey) =>
      settings.run(vaultActions.removeModelKey, { keyId }),
    onSuccess: (_done, { label }) => {
      notice.done(`${label} was removed.`);
    },
    onError: (cause) => {
      notice.failed("The model key could not be removed", cause);
    },
    onSettled: reload,
  });
  const busy = add.isPending || replace.isPending || remove.isPending;
  const may = (scope: ModelKey["scope"]) =>
    scope === "team" ? vault.role.manageTeam : vault.role.managePersonal;
  const mayAdd = vault.scopes.some(may);
  const detailOf = (key: ModelKey) =>
    [
      vault.providers.find(({ id }) => id === key.provider)?.label ??
        key.provider,
      vault.scopes.length > 1
        ? key.scope === "team"
          ? "Team"
          : "Just you"
        : null,
      `Added ${dateText(key.createdAt)}`,
      key.baseUrl,
    ]
      .filter((part) => part !== null)
      .join(" · ");
  return (
    <SettingsGroup
      title="Provider keys"
      label="Model keys"
      note={
        mayAdd
          ? "Each key is checked with its provider when you add it."
          : "Only Team owners and admins can add model keys here."
      }
      aside={
        mayAdd ? (
          <Button
            size="xs"
            disabled={busy}
            // Setup that needs a model lands here, one press from adding it.
            autoFocus={focus}
            onClick={() => {
              add.mutate({}, afterwards);
            }}
          >
            Add model key
          </Button>
        ) : undefined
      }
    >
      <DataList density="compact" aria-label="Model keys">
        {vault.modelKeys.length === 0 ? (
          <SettingsEmpty>
            <NoModelKeys />
          </SettingsEmpty>
        ) : null}
        {vault.modelKeys.map((key) => (
          <Fragment key={key.keyId}>
            <SettingsRow
              icon={<Sigil name="restricted" />}
              title={key.label}
              detail={detailOf(key)}
              end={
                <>
                  {unprotected(vault, "model-key", key.keyId) ? (
                    <Unprotected />
                  ) : null}
                  {may(key.scope) ? (
                    <RowActions label={`More for ${key.label}`}>
                      {settings.offers(vaultActions.modelKeyUsage) ? (
                        <DropdownMenuItem
                          onClick={() => {
                            setHistory((shown) =>
                              shown === key.keyId ? null : key.keyId,
                            );
                          }}
                        >
                          Usage
                        </DropdownMenuItem>
                      ) : null}
                      {settings.offers(vaultActions.replaceModelKey) ? (
                        <DropdownMenuItem
                          disabled={busy}
                          onClick={() => {
                            replace.mutate({ keyId: key.keyId }, afterwards);
                          }}
                        >
                          Rotate
                        </DropdownMenuItem>
                      ) : null}
                      <DropdownMenuItem
                        disabled={busy}
                        onClick={() => {
                          setRemoving(key);
                        }}
                      >
                        Remove
                      </DropdownMenuItem>
                    </RowActions>
                  ) : null}
                </>
              }
            />
            {history === key.keyId ? (
              <ModelKeyUsage vault={vault} modelKey={key} />
            ) : null}
          </Fragment>
        ))}
      </DataList>
      <SettingsConfirm
        open={removing !== null}
        title={`Remove ${removing?.label ?? "this key"}?`}
        description="Agents that run on this key stop replying until they get another."
        confirmLabel="Remove"
        onClose={() => {
          setRemoving(null);
        }}
        onConfirm={() => {
          if (removing !== null) remove.mutate(removing);
        }}
      />
    </SettingsGroup>
  );
}

function NoModelKeys() {
  const settings = useSettings();
  const chosen = settings.offers(vaultActions.agentModels);
  const models = useQuery({ ...agentModelsQuery(settings), enabled: chosen });
  // A host without a model per Agent always serves its own default.
  switch (chosen ? models.data?.models : "ready") {
    case "ready":
      return "No model keys yet. Agents use the default model until you add one.";
    case "missing":
      return "No model keys yet. No model is connected, so Agents can’t answer until you add one.";
    default:
      return "No model keys yet.";
  }
}

function ModelKeyUsage({
  vault,
  modelKey: { keyId, label },
}: {
  vault: Vault;
  modelKey: ModelKey;
}) {
  const usage = useQuery(modelKeyUsageQuery(useSettings(), keyId));
  return <Usage vault={vault} name={label} usage={usage} />;
}

function Secrets({ vault }: { vault: Vault }) {
  const reload = useReload();
  const add = useQuestion(vaultActions.addSecret, {
    done: "The secret was stored. Choose who may use it.",
    failed: "The secret could not be stored",
  });
  const manage = vault.role.manageTeam;
  return (
    <SettingsGroup
      title="Secrets"
      note={
        manage
          ? "A key or token that is sent only to the sites you name, for the Agents and Computers you choose."
          : "Only Team owners and admins can add or change secrets."
      }
      aside={
        manage ? (
          <Button
            size="xs"
            variant="outline"
            disabled={add.isPending}
            onClick={() => {
              add.mutate({}, { onSettled: () => void reload() });
            }}
          >
            Add secret
          </Button>
        ) : undefined
      }
    >
      <Credentials
        vault={vault}
        label="Secrets"
        empty="No secrets yet."
        credentials={vault.credentials.filter(({ kind }) => kind === "secret")}
      />
    </SettingsGroup>
  );
}

function Credentials({
  vault,
  label,
  empty,
  credentials,
}: {
  vault: Vault;
  label: string;
  empty: string;
  credentials: Vault["credentials"];
}) {
  return (
    <DataList density="compact" aria-label={label}>
      {credentials.length === 0 ? <SettingsEmpty>{empty}</SettingsEmpty> : null}
      {credentials.map((credential) => (
        <CredentialRow
          key={credential.connectionId}
          vault={vault}
          credential={credential}
          unprotected={unprotected(
            vault,
            "connection",
            credential.connectionId,
          )}
        />
      ))}
    </DataList>
  );
}
