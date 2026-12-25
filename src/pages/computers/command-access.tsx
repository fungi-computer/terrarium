import { computersActions } from "@fungi.computer/agar/settings/computers";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { Select } from "@fungi.computer/caps/components/select";
import { SettingsRow } from "@fungi.computer/tourtois/settings-item";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { notice } from "../shared/notice.js";
import { newRequestId } from "../shared/request-id.js";
import { computersKeys } from "./keys.js";

type Kind = "member" | "agent";
type Entry = Readonly<{ kind: Kind; id: string; name: string }>;

const from = (kind: Kind, people: readonly { id: string; name: string }[]) =>
  people.map((person): Entry => ({ kind, ...person }));

/** Who may run commands on one Computer, beside its creator and Team owners. */
export function CommandAccess({
  computer,
}: {
  computer: Readonly<{ computerId: string; name: string }>;
}) {
  const settings = useSettings();
  const cache = useQueryClient();
  const { computerId } = computer;
  const queryKey = computersKeys.commandAccess(computerId);
  const [adding, setAdding] = useState("");
  const list = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      settings.run(computersActions.commandAccess, { computerId }, { signal }),
    refetchInterval: ({ state }) =>
      state.data?.applying === true ? 2_000 : false,
  });
  const change = useMutation({
    mutationFn: ({ kind, id, allowed }: Entry & { allowed: boolean }) =>
      settings.run(computersActions.setCommandAccess, {
        computerId,
        kind,
        id,
        allowed,
        requestId: newRequestId(),
      }),
    onSuccess: (_result, { name, allowed }) => {
      setAdding("");
      notice.done(
        allowed
          ? `${name} can run commands on ${computer.name}.`
          : `${name} can't run commands on ${computer.name} anymore.`,
      );
    },
    onError: (cause) => {
      notice.failed("Command access wasn't changed", cause);
    },
    onSettled: () => cache.invalidateQueries({ queryKey }),
  });
  const access = list.data;
  const allowed =
    access === undefined
      ? []
      : [...from("member", access.members), ...from("agent", access.agents)];
  const addable =
    access === undefined
      ? []
      : [
          ...from("member", access.addable.members),
          ...from("agent", access.addable.agents),
        ];
  const chosen = addable.find(({ kind, id }) => `${kind}:${id}` === adding);
  return (
    <section aria-label={`${computer.name} command access`}>
      <h4 className="tourtois-settings-subhead">Command access</h4>
      <p className="tourtois-settings-note" role="status">
        {access?.applying === true
          ? `${computer.name} is applying the last change…`
          : "Its creator and the Team's owners and admins can always run commands."}
      </p>
      <LoadState name="Command access" query={list} />
      {access === undefined ? null : (
        <DataList
          density="compact"
          aria-label={`Who can run commands on ${computer.name}`}
        >
          {allowed.map((entry) => (
            <SettingsRow
              key={`${entry.kind}:${entry.id}`}
              title={entry.name}
              detail={entry.kind === "member" ? "Member" : "Agent"}
              end={
                access.canManage ? (
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={change.isPending}
                    aria-label={`Remove ${entry.name}`}
                    onClick={() => {
                      change.mutate({ ...entry, allowed: false });
                    }}
                  >
                    Remove
                  </Button>
                ) : undefined
              }
            />
          ))}
          {access.canManage ? (
            <SettingsRow
              title="Allow someone else"
              end={
                <>
                  <span className="tourtois-settings-row-select">
                    <Select
                      aria-label={`Who else can run commands on ${computer.name}`}
                      value={chosen === undefined ? "" : adding}
                      onChange={(event) => {
                        setAdding(event.target.value);
                      }}
                    >
                      <option value="">Choose…</option>
                      {addable.map(({ kind, id, name }) => (
                        <option key={`${kind}:${id}`} value={`${kind}:${id}`}>
                          {`${name} (${kind === "member" ? "member" : "Agent"})`}
                        </option>
                      ))}
                    </Select>
                  </span>
                  <Button
                    size="xs"
                    disabled={chosen === undefined || change.isPending}
                    onClick={() => {
                      if (chosen !== undefined)
                        change.mutate({ ...chosen, allowed: true });
                    }}
                  >
                    Allow
                  </Button>
                </>
              }
            />
          ) : (
            <SettingsRow title="Only its creator, an owner or an admin can change this" />
          )}
        </DataList>
      )}
    </section>
  );
}
