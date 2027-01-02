import { keysActions } from "@fungi.computer/agar/settings/keys";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { DropdownMenuItem } from "@fungi.computer/caps/components/dropdown-menu";
import { Sigil } from "@fungi.computer/sigils";
import { SettingsConfirm } from "@fungi.computer/tourtois/settings-confirm";
import {
  SettingsEmpty,
  SettingsGroup,
  SettingsPageHead,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import type * as z from "zod";
import { useSettings, type Settings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { notice } from "../shared/notice.js";
import { newRequestId } from "../shared/request-id.js";
import { RowActions } from "../shared/row-actions.js";
import { useQuestion } from "../shared/use-question.js";

type Run = Pick<Settings, "run">;
type Key = z.output<typeof keysActions.list.output>["keys"][number];
type Permissions = z.output<typeof keysActions.options.output>["permissions"];
/** One press on Revoke; sending it again repeats it, never another. */
type Revocation = z.output<typeof keysActions.revoke.input>;

const keysQuery = (settings: Run) =>
  queryOptions({
    queryKey: ["settings", "keys", "list"],
    queryFn: ({ signal }) => settings.run(keysActions.list, {}, { signal }),
  });
const permissionsQuery = (settings: Run) =>
  queryOptions({
    queryKey: ["settings", "keys", "permissions"],
    queryFn: ({ signal }) => settings.run(keysActions.options, {}, { signal }),
  });

/** What a key may do, in the names the person knows. */
function accessOf({ grants }: Key, permissions: Permissions): string {
  if (grants.length === 0)
    return "Authority unavailable; revoke and issue a new key.";
  return grants
    .map(({ capability, targets }) => {
      const known = permissions.find((one) => one.capability === capability);
      const reach =
        targets.kind === "all"
          ? "all current and future targets"
          : targets.ids
              .map(
                (id) =>
                  known?.targets?.find((target) => target.id === id)?.name ??
                  id,
              )
              .join(", ");
      return `${known?.label ?? capability}: ${reach}`;
    })
    .join(" · ");
}

const day = (time: number) => new Date(time).toLocaleDateString();

/** The API keys page. Keys are made and changed in the host's own window. */
export function ApiKeys() {
  const settings = useSettings();
  const client = useQueryClient();
  const keys = useQuery(keysQuery(settings));
  const permissions = useQuery(permissionsQuery(settings));
  const reload = () =>
    client.invalidateQueries({ queryKey: keysQuery(settings).queryKey });
  const afterwards = { onSettled: () => void reload() };
  const create = useQuestion(keysActions.create, {
    failed: "The key wasn't created",
  });
  const change = useQuestion(keysActions.changeAccess, {
    done: "Access changed.",
    failed: "The key's access wasn't changed",
  });
  const [revoking, setRevoking] = useState<Key | null>(null);
  // A revocation some users of the key still miss, or that wasn't confirmed.
  const [open, setOpen] = useState<Readonly<{
    input: Revocation;
    words: string;
  }> | null>(null);
  const revoke = useMutation({
    mutationFn: (input: Revocation) => settings.run(keysActions.revoke, input),
    onSuccess: async ({ delivery }, input) => {
      if (delivery.state === "pending")
        setOpen({
          input,
          words: `Changes are recorded; enforcement is pending on ${String(delivery.outstanding)} recipient(s). Retry to check delivery.`,
        });
      else {
        setOpen(null);
        notice.done("Key revoked.");
      }
      await reload();
    },
    onError: async (cause, input) => {
      setOpen({
        input,
        words: "The key may still work until it is confirmed as revoked.",
      });
      notice.failed("The key change failed", cause);
      await reload();
    },
  });
  const busy = create.isPending || change.isPending || revoke.isPending;
  return (
    <section className="tourtois-settings-stack" aria-label="Keys">
      <SettingsPageHead
        title="API keys"
        intro="Anyone holding a key can act with your access, within what you choose here, until it expires or you revoke it."
      />
      <div role="note" className="tourtois-settings-notice">
        <p>
          If you created a key but never saw its secret, it may still be saved.
          Find it in this list and revoke it before creating another. Secrets
          are shown only once and cannot be retrieved later.
        </p>
      </div>
      {open === null ? null : (
        <div role="status" className="tourtois-settings-notice">
          <p>{open.words}</p>
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => {
              revoke.mutate(open.input);
            }}
          >
            Retry key change
          </Button>
        </div>
      )}
      <SettingsGroup
        title="Keys"
        aside={
          settings.offers(keysActions.create) ? (
            <Button
              size="xs"
              disabled={busy}
              onClick={() => {
                create.mutate({}, afterwards);
              }}
            >
              New key
            </Button>
          ) : undefined
        }
      >
        {keys.data === undefined ? (
          <LoadState name="Your keys" query={keys} />
        ) : (
          <DataList density="compact" aria-label="Keys">
            {keys.data.keys.length === 0 ? (
              <SettingsEmpty>No keys yet.</SettingsEmpty>
            ) : null}
            {keys.data.keys.map((key) => (
              <SettingsRow
                key={key.keyId}
                icon={<Sigil name="restricted" />}
                title={key.name}
                detail={accessOf(key, permissions.data?.permissions ?? [])}
                end={
                  <>
                    <small className="tourtois-settings-row-date">
                      {datesOf(key, settings.identity.scope === "oyster")}
                    </small>
                    {key.revokedAt === null && key.access?.revoke !== false ? (
                      <RowActions label={`More for ${key.name}`}>
                        {settings.offers(keysActions.changeAccess) &&
                        key.access?.grants !== false &&
                        key.grants.length > 0 ? (
                          <DropdownMenuItem
                            disabled={busy}
                            onClick={() => {
                              change.mutate({ keyId: key.keyId }, afterwards);
                            }}
                          >
                            Change access
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuItem
                          disabled={busy}
                          onClick={() => {
                            setRevoking(key);
                          }}
                        >
                          Revoke
                        </DropdownMenuItem>
                      </RowActions>
                    ) : null}
                  </>
                }
              />
            ))}
          </DataList>
        )}
      </SettingsGroup>
      <SettingsConfirm
        open={revoking !== null}
        title={`Revoke ${revoking?.name ?? "this key"}?`}
        description="Anything using this key stops working at once. A revoked key cannot be restored; you create a new one."
        confirmLabel="Revoke key"
        onClose={() => {
          setRevoking(null);
        }}
        onConfirm={() => {
          if (revoking !== null)
            revoke.mutate({
              keyId: revoking.keyId,
              requestId: newRequestId(),
            });
        }}
      />
    </section>
  );
}

/** When it was used and when it ends; only Oyster notes every use. */
function datesOf(key: Key, tracksUse: boolean): string {
  if (key.revokedAt !== null) return `Revoked ${day(key.revokedAt)}`;
  const ends =
    key.expiresAt === null
      ? "Never expires"
      : `${key.expiresAt <= Date.now() ? "Expired" : "Expires"} ${day(key.expiresAt)}`;
  if (key.lastUsedAt !== null)
    return `Last used ${day(key.lastUsedAt)} · ${ends}`;
  return tracksUse ? `Never used · ${ends}` : ends;
}
