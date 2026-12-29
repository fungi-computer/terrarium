import { computersActions } from "@fungi.computer/agar/settings/computers";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@fungi.computer/caps/components/dialog";
import { DropdownMenuItem } from "@fungi.computer/caps/components/dropdown-menu";
import { Status } from "@fungi.computer/caps/components/status";
import {
  SettingsEmpty,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { notice } from "../shared/notice.js";
import { RowActions } from "../shared/row-actions.js";
import { computersKeys } from "./keys.js";

type Change = "stop" | "start" | "restart" | "remove";

const states = {
  up: { label: "Running", tone: "success", motion: "none" },
  restarting: { label: "Restarting", tone: "warning", motion: "pulse" },
  down: { label: "Stopped", tone: "neutral", motion: "none" },
  asleep: { label: "Asleep", tone: "neutral", motion: "none" },
} as const;
const changed = {
  stop: "stopped",
  start: "started",
  restart: "restarted",
  remove: "removed",
} as const satisfies Record<Change, string>;
const notStopped = {
  unreachable: "the Computer could not be reached",
  refused: "the service manager refused to stop it",
  missing: "the service manager could not find it",
  timeout: "the service manager did not answer in time",
  stuck: "it kept running after being killed",
  other: "of our bug",
} as const;

/**
 * The programs that start whenever this Computer wakes. The list is read once
 * and after each change, never on a timer: an open page must not hold a
 * Computer awake.
 */
export function Programs({
  computer,
}: {
  computer: Readonly<{ computerId: string; name: string }>;
}) {
  const settings = useSettings();
  const cache = useQueryClient();
  const { computerId } = computer;
  const queryKey = computersKeys.programs(computerId);
  const [output, setOutput] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const list = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      settings.run(computersActions.programs, { computerId }, { signal }),
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const change = useMutation({
    mutationFn: (input: { name: string; change: Change }) =>
      settings.run(computersActions.changeProgram, { computerId, ...input }),
    onSuccess: (result, input) => {
      const still = result.stillRunning;
      if (still === undefined) {
        notice.done(`${input.name} ${changed[input.change]}.`);
        return;
      }
      const ref = still.ref === undefined ? "" : ` (ref ${still.ref})`;
      notice.unknown(
        `${input.name} is removed from the list, but its running copy may keep running or restart until ${computer.name} next restarts, because ${notStopped[still.reason]}${ref}.`,
      );
    },
    onError: (cause, input) => {
      notice.failed(`${input.name} wasn't ${changed[input.change]}`, cause);
    },
    onSettled: () => cache.invalidateQueries({ queryKey }),
  });
  const canChange = settings.offers(computersActions.changeProgram);
  const canRead = settings.offers(computersActions.programOutput);
  return (
    <section aria-label={`${computer.name} programs`}>
      <div className="tourtois-settings-subhead">
        <h4>Programs</h4>
        <Button
          size="xs"
          variant="ghost"
          loading={list.isFetching}
          aria-label={`Refresh ${computer.name} programs`}
          onClick={() => void list.refetch()}
        >
          Refresh
        </Button>
      </div>
      <p className="tourtois-settings-note">
        They restart every time this Computer wakes. Its Agents can add them.
      </p>
      <LoadState name="The programs" query={list} />
      {list.data === undefined ? null : (
        <DataList density="compact" aria-label={`${computer.name} programs`}>
          {list.data.programs.length === 0 ? (
            <SettingsEmpty>No programs yet.</SettingsEmpty>
          ) : (
            list.data.programs.map((program) => (
              <SettingsRow
                key={program.name}
                title={<span title={program.command}>{program.name}</span>}
                detail={[
                  program.port === undefined
                    ? null
                    : `Port ${String(program.port)}`,
                  program.addedBy === "agent"
                    ? "Added by an Agent"
                    : "Added by a person",
                ]
                  .filter((part) => part !== null)
                  .join(" · ")}
                end={
                  <>
                    <Status size="compact" {...states[program.state]} />
                    {canChange || canRead ? (
                      <RowActions label={`Actions for ${program.name}`}>
                        {canChange ? (
                          <>
                            <DropdownMenuItem
                              disabled={change.isPending}
                              onClick={() => {
                                change.mutate({
                                  name: program.name,
                                  change: program.enabled ? "stop" : "start",
                                });
                              }}
                            >
                              {program.enabled ? "Stop" : "Start"}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={change.isPending}
                              onClick={() => {
                                change.mutate({
                                  name: program.name,
                                  change: "restart",
                                });
                              }}
                            >
                              Restart
                            </DropdownMenuItem>
                          </>
                        ) : null}
                        {canRead ? (
                          <DropdownMenuItem
                            onClick={() => {
                              setOutput(program.name);
                            }}
                          >
                            Show output
                          </DropdownMenuItem>
                        ) : null}
                        {canChange ? (
                          <DropdownMenuItem
                            disabled={change.isPending}
                            onClick={() => {
                              setRemoving(program.name);
                            }}
                          >
                            Remove
                          </DropdownMenuItem>
                        ) : null}
                      </RowActions>
                    ) : null}
                  </>
                }
              />
            ))
          )}
        </DataList>
      )}
      {removing === null ? null : (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setRemoving(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Remove {removing}?</DialogTitle>
              <DialogDescription>
                It stops, and {computer.name} won&apos;t start it again. Its
                files are kept.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setRemoving(null);
                }}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  change.mutate({ name: removing, change: "remove" });
                  setRemoving(null);
                }}
              >
                Remove
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {output === null ? null : (
        <ProgramOutput
          computerId={computerId}
          name={output}
          onClose={() => {
            setOutput(null);
          }}
        />
      )}
    </section>
  );
}

function ProgramOutput({
  computerId,
  name,
  onClose,
}: {
  computerId: string;
  name: string;
  onClose: () => void;
}) {
  const settings = useSettings();
  const read = useQuery({
    queryKey: computersKeys.programOutput(computerId, name),
    queryFn: ({ signal }) =>
      settings.run(
        computersActions.programOutput,
        { computerId, name },
        { signal },
      ),
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{name} output</DialogTitle>
          <DialogDescription>
            {read.data?.truncated === true
              ? "The latest lines; earlier ones are left out."
              : "What it has written so far."}
          </DialogDescription>
        </DialogHeader>
        <LoadState name="The output" query={read} />
        {read.data === undefined ? null : (
          <pre className="tourtois-program-output" tabIndex={0}>
            {read.data.lines.length === 0
              ? "Nothing yet."
              : read.data.lines.join("\n")}
          </pre>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
