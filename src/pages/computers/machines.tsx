import { computersActions } from "@fungi.computer/agar/settings/computers";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { Status } from "@fungi.computer/caps/components/status";
import { SettingsRow } from "@fungi.computer/tourtois/settings-item";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { copyText, notice } from "../shared/notice.js";
import { computersKeys } from "./keys.js";

/** A person's own machines that share a folder with this Computer. */
export function Machines({
  computer,
}: {
  computer: Readonly<{ computerId: string; name: string }>;
}) {
  const settings = useSettings();
  const cache = useQueryClient();
  const { computerId, name } = computer;
  const queryKey = computersKeys.machines(computerId);
  const list = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      settings.run(computersActions.machines, { computerId }, { signal }),
    refetchInterval: 10_000,
  });
  const detach = useMutation({
    mutationFn: (machine: { machineId: string; label: string }) =>
      settings.run(computersActions.detachMachine, {
        computerId,
        machineId: machine.machineId,
      }),
    onSuccess: (_result, { label }) => {
      notice.done(`${label} is detached from ${name}.`);
    },
    onError: (cause, { label }) => {
      notice.failed(`${label} wasn't detached from ${name}`, cause);
    },
    onSettled: () => cache.invalidateQueries({ queryKey }),
  });
  const command = `fungi computer attach ${name} <folder>`;
  return (
    <section aria-label={`${name} machines`}>
      <h4 className="tourtois-settings-subhead">Your own machines</h4>
      <LoadState name="The machines" query={list} />
      <DataList density="compact" aria-label={`${name} machines`}>
        {list.data?.machines.map((machine) => {
          const label = machine.name ?? "Machine";
          return (
            <SettingsRow
              key={machine.machineId}
              title={label}
              detail={machine.folder}
              end={
                <>
                  <Status
                    size="compact"
                    tone={
                      machine.saveProblem !== null
                        ? "warning"
                        : machine.online
                          ? "success"
                          : "neutral"
                    }
                    label={
                      machine.saveProblem !== null
                        ? "Not saving"
                        : machine.online
                          ? "Online"
                          : "Offline"
                    }
                  />
                  {machine.detachable ? (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={detach.isPending}
                      aria-label={`Detach ${label}`}
                      onClick={() => {
                        detach.mutate({ machineId: machine.machineId, label });
                      }}
                    >
                      Detach
                    </Button>
                  ) : null}
                </>
              }
            />
          );
        })}
        <SettingsRow
          title="Share a folder both ways"
          detail={<code>{command}</code>}
          end={
            <Button
              size="xs"
              variant="ghost"
              aria-label={`Copy the command that attaches a folder to ${name}`}
              onClick={() => void copyText(command, "Command")}
            >
              Copy
            </Button>
          }
        />
      </DataList>
      {list.data?.machines.map(({ machineId, name: label, saveProblem }) =>
        saveProblem === null ? null : (
          <p
            key={machineId}
            className="tourtois-settings-note"
            role="status"
          >{`${label ?? "Machine"}: this folder is not being saved. Fungi keeps trying. Reason: ${saveProblem}`}</p>
        ),
      )}
    </section>
  );
}
