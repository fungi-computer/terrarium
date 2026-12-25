import { vaultActions } from "@fungi.computer/agar/settings/vault";
import { DataRow } from "@fungi.computer/caps/components/data-list";
import { DropdownMenuItem } from "@fungi.computer/caps/components/dropdown-menu";
import { FieldSet } from "@fungi.computer/caps/components/field";
import { Status } from "@fungi.computer/caps/components/status";
import { Sigil } from "@fungi.computer/sigils";
import { SettingsConfirm } from "@fungi.computer/tourtois/settings-confirm";
import { SettingsRow } from "@fungi.computer/tourtois/settings-item";
import { Choice } from "@fungi.computer/nacre/settings-forms";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useState } from "react";
import type * as z from "zod";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { notice } from "../shared/notice.js";
import { RowActions } from "../shared/row-actions.js";
import { useQuestion } from "../shared/use-question.js";
import {
  usageQuery,
  vaultQuery,
  type Credential,
  type Use,
  type Vault,
} from "./queries.js";

type Access = z.output<typeof vaultActions.changeAccess.input>;

const placementText = (placement: Credential["placement"]) =>
  placement === null
    ? null
    : placement === "bearer"
      ? "Bearer token"
      : placement === "basic"
        ? "Basic sign-in"
        : "header" in placement
          ? `${placement.header} header`
          : `?${placement.query}`;
const credentialText = {
  value: "Pasted value",
  "sign-in": "Sign-in",
  none: "No credential",
} as const;
const stateText = {
  active: null,
  pending: "Waiting for sign-in",
  reconnect_required: "Sign in again",
} as const;

const count = (many: number, one: string) =>
  many === 0 ? null : `${String(many)} ${many === 1 ? one : `${one}s`}`;
function usersText({ kind, subjects }: Credential): string {
  const of = (wanted: "agent" | "computer") =>
    subjects.filter((subject) => subject.kind === wanted).length;
  const users = [count(of("agent"), "Agent"), count(of("computer"), "Computer")]
    .filter((part) => part !== null)
    .join(", ");
  if (users !== "") return `Used by ${users}`;
  return kind === "secret" ? "Nobody can use it yet" : "No Agent has it yet";
}

const detailOf = (credential: Credential) =>
  (credential.kind === "secret"
    ? [
        ...(credential.destinations ?? []).map(
          ({ host, pathPrefix, methods }) =>
            `${host}${pathPrefix ?? ""} (${methods.join(", ")})`,
        ),
        placementText(credential.placement),
        usersText(credential),
      ]
    : [
        credential.origin,
        credentialText[credential.credential],
        stateText[credential.state],
        usersText(credential),
      ]
  )
    .filter((part) => part !== null)
    .join(" · ");

/** One stored secret, or what one Connection signs in with. */
export function CredentialRow({
  vault,
  credential,
  unprotected,
}: {
  vault: Vault;
  credential: Credential;
  /** Its value isn't hidden in transcripts yet. */
  unprotected: boolean;
}) {
  const settings = useSettings();
  const client = useQueryClient();
  const reload = () =>
    client.invalidateQueries({ queryKey: vaultQuery(settings).queryKey });
  const afterwards = { onSettled: () => void reload() };
  const { connectionId, label: name } = credential;
  const secret = credential.kind === "secret";
  const manage = vault.role.manageTeam;
  const [shown, setShown] = useState<"scope" | "usage" | null>(null);
  const [revoking, setRevoking] = useState(false);
  const replace = useQuestion(vaultActions.replaceCredential, {
    done: `${name} now uses the new value.`,
    failed: `${name} could not be replaced`,
  });
  const sites = useQuestion(vaultActions.changeSites, {
    done: `${name} now goes only to these sites.`,
    failed: "The sites could not be saved",
  });
  const revoke = useMutation({
    mutationFn: () =>
      settings.run(vaultActions.revoke, {
        connectionId,
        expectedVersion: credential.version,
      }),
    onSuccess: () => {
      notice.done(`${name} was revoked.`);
    },
    onError: (cause) => {
      notice.failed(`${name} could not be revoked`, cause);
    },
    onSettled: reload,
  });
  const busy = replace.isPending || sites.isPending || revoke.isPending;
  const toggle = (panel: "scope" | "usage") => {
    setShown((current) => (current === panel ? null : panel));
  };
  return (
    <>
      <SettingsRow
        icon={<Sigil name="restricted" />}
        title={name}
        detail={detailOf(credential)}
        end={
          <>
            {unprotected ? <Unprotected /> : null}
            <RowActions label={`More for ${name}`}>
              {secret ? (
                <DropdownMenuItem
                  onClick={() => {
                    toggle("scope");
                  }}
                >
                  Who may use it
                </DropdownMenuItem>
              ) : null}
              {secret && manage ? (
                <DropdownMenuItem
                  disabled={busy}
                  onClick={() => {
                    sites.mutate({ connectionId }, afterwards);
                  }}
                >
                  Change sites
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                onClick={() => {
                  toggle("usage");
                }}
              >
                Usage
              </DropdownMenuItem>
              {manage &&
              credential.credential === "value" &&
              settings.offers(vaultActions.replaceCredential) ? (
                <DropdownMenuItem
                  disabled={busy}
                  onClick={() => {
                    replace.mutate({ connectionId }, afterwards);
                  }}
                >
                  Rotate
                </DropdownMenuItem>
              ) : null}
              {manage && (secret || credential.credential !== "none") ? (
                <DropdownMenuItem
                  disabled={busy}
                  onClick={() => {
                    setRevoking(true);
                  }}
                >
                  Revoke
                </DropdownMenuItem>
              ) : null}
            </RowActions>
          </>
        }
      />
      {shown === "scope" ? (
        <Scope vault={vault} credential={credential} onChanged={reload} />
      ) : null}
      {shown === "usage" ? (
        <CredentialUsage vault={vault} credential={credential} />
      ) : null}
      <SettingsConfirm
        open={revoking}
        title={`Revoke ${name}?`}
        description={
          secret
            ? "It is deleted. The next request that needs it is refused, with no restart."
            : "The Connection stays, without its value, until you add a new one."
        }
        confirmLabel="Revoke"
        onClose={() => {
          setRevoking(false);
        }}
        onConfirm={() => {
          revoke.mutate();
        }}
      />
    </>
  );
}

/** Marks a value stored before transcripts could hide it. */
export const Unprotected = () => (
  <Status
    glyph="dot"
    tone="warning"
    size="compact"
    label="Replace to protect"
  />
);

function Scope({
  vault,
  credential,
  onChanged,
}: {
  vault: Vault;
  credential: Credential;
  onChanged: () => Promise<void>;
}) {
  const settings = useSettings();
  const change = useMutation({
    mutationFn: (input: Access) =>
      settings.run(vaultActions.changeAccess, input),
    onError: (cause) => {
      notice.failed("Who may use it could not be changed", cause);
    },
    onSettled: onChanged,
  });
  const manage = vault.role.manageTeam;
  const group = (
    kind: Access["subject"]["kind"],
    legend: string,
    items: Vault["subjects"]["agents"],
  ) => (
    <FieldSet legend={legend} disabled={!manage}>
      {items.length === 0 ? (
        <p className="tourtois-settings-empty">{`No ${legend} yet.`}</p>
      ) : (
        <div className="tourtois-vault-choices">
          {items.map(({ id, name }) => (
            <Choice
              key={id}
              label={name}
              checked={credential.subjects.some(
                (subject) => subject.kind === kind && subject.id === id,
              )}
              disabled={!manage || change.isPending}
              onChange={(event) => {
                change.mutate({
                  connectionId: credential.connectionId,
                  subject: { kind, id },
                  allowed: event.currentTarget.checked,
                });
              }}
            />
          ))}
        </div>
      )}
    </FieldSet>
  );
  return (
    <DataRow>
      <div
        role="group"
        aria-label={`Who may use ${credential.label}`}
        className="tourtois-vault-item"
      >
        {group("agent", "Agents", vault.subjects.agents)}
        {group("computer", "Computers", vault.subjects.computers)}
        <p className="tourtois-vault-panel-copy">
          Anyone who can run commands on the Computer this Agent works on can
          use this secret while it works, only on the sites you allow. A grant
          to an Agent never reaches the visitors its channels talk to.
        </p>
      </div>
    </DataRow>
  );
}

const outcomes = {
  placed: { text: "Sent", tone: "success" },
  upstream_status: { text: "Answered", tone: "success" },
  refused_destination: { text: "Refused: wrong site", tone: "error" },
  refused_grant: { text: "Refused: not allowed", tone: "error" },
  failed: { text: "No answer", tone: "warning" },
} as const;
const unnamed = {
  agent: "An Agent",
  app: "An App",
  computer: "A Computer",
  "team-key": "A Team key",
} as const;
const timeText = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

function userName({ subjects }: Vault, { subject }: Use): string {
  if (subject === null) return "Unknown caller";
  const { kind, id } = subject;
  const listed =
    kind === "agent"
      ? subjects.agents
      : kind === "computer"
        ? subjects.computers
        : [];
  return listed.find((item) => item.id === id)?.name ?? unnamed[kind];
}

/** Every recorded use of one stored value. */
export function Usage({
  vault,
  name,
  usage,
}: {
  vault: Vault;
  /** What the value is called. */
  name: string;
  usage: UseQueryResult<Readonly<{ uses: readonly Use[] }>>;
}) {
  return (
    <DataRow>
      <div
        role="group"
        aria-label={`History of ${name}`}
        className="tourtois-vault-item"
      >
        <LoadState name="Its uses" query={usage} />
        {usage.data?.uses.length === 0 ? (
          <p className="tourtois-settings-empty">Not used yet.</p>
        ) : null}
        {usage.data !== undefined && usage.data.uses.length > 0 ? (
          <ul className="tourtois-vault-usage" aria-label={`Uses of ${name}`}>
            {usage.data.uses.map((use) => (
              <li
                key={`${String(use.lastAt)}:${use.subject?.kind ?? ""}:${use.subject?.id ?? ""}:${use.outcome}:${use.host ?? ""}:${use.method ?? ""}:${String(use.status)}`}
                className="tourtois-vault-use"
              >
                <Status
                  glyph="dot"
                  size="compact"
                  tone={outcomes[use.outcome].tone}
                  label={
                    outcomes[use.outcome].text +
                    (use.status === null ? "" : ` ${String(use.status)}`)
                  }
                />
                <span className="tourtois-vault-use-who">
                  {userName(vault, use)}
                </span>
                <span className="tourtois-vault-use-where tourtois-vault-mono">
                  {[use.method, use.host].filter(Boolean).join(" ")}
                </span>
                <span className="tourtois-vault-use-when">
                  {use.count > 1 ? `${String(use.count)}× · ` : ""}
                  {timeText(use.lastAt)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="tourtois-vault-panel-copy">
          Each use is kept for 90 days: who, when, the site and the outcome.
          Never the value, the full path or the reply.
        </p>
      </div>
    </DataRow>
  );
}

function CredentialUsage({
  vault,
  credential,
}: {
  vault: Vault;
  credential: Credential;
}) {
  const usage = useQuery(usageQuery(useSettings(), credential.connectionId));
  return <Usage vault={vault} name={credential.label} usage={usage} />;
}
