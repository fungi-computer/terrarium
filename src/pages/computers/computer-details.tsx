import { computersActions } from "@fungi.computer/agar/settings/computers";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { Disclosure } from "@fungi.computer/caps/components/disclosure";
import { SettingsRow } from "@fungi.computer/tourtois/settings-item";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSettings } from "../../settings.js";
import { useQuestion } from "../shared/use-question.js";
import { CommandAccess } from "./command-access.js";
import { Machines } from "./machines.js";
import { Programs } from "./programs.js";

type Computer = Readonly<{ computerId: string; name: string }>;

/** What fills the details; a host that offers none of it shows no details. */
export const detailActions = [
  computersActions.machines,
  computersActions.programs,
  computersActions.commandAccess,
  computersActions.delete,
];

/**
 * The rest of one Computer, read only once it is opened: reading the programs
 * of a running Computer keeps it awake.
 */
export function ComputerDetails({ computer }: { computer: Computer }) {
  const { offers } = useSettings();
  const [open, setOpen] = useState(false);
  return (
    <Disclosure
      size="row"
      className="tourtois-computer-details"
      open={open}
      onOpenChange={setOpen}
      summary="Machines, programs and command access"
    >
      {offers(computersActions.machines) ? (
        <Machines computer={computer} />
      ) : null}
      {offers(computersActions.programs) ? (
        <Programs computer={computer} />
      ) : null}
      {offers(computersActions.commandAccess) ? (
        <CommandAccess computer={computer} />
      ) : null}
      <DeleteComputer computer={computer} />
    </Disclosure>
  );
}

function DeleteComputer({ computer }: { computer: Computer }) {
  const settings = useSettings();
  const cache = useQueryClient();
  const remove = useQuestion(computersActions.delete, {
    done: `${computer.name} is deleted.`,
    failed: `${computer.name} isn't deleted yet`,
    onDone: () => cache.invalidateQueries(),
    // A delete that did not finish still lists, as deleting: read it again.
    onClosed: () => cache.invalidateQueries(),
  });
  if (!settings.offers(computersActions.delete)) return null;
  return (
    <DataList density="compact" aria-label={`Delete ${computer.name}`}>
      <SettingsRow
        title="Delete this Computer"
        detail="Its files are erased for good."
        end={
          <Button
            size="xs"
            variant="ghost-destructive"
            className="text-error"
            disabled={remove.isPending}
            aria-label={`Delete ${computer.name}`}
            onClick={() => {
              remove.mutate({ computerId: computer.computerId });
            }}
          >
            Delete
          </Button>
        }
      />
    </DataList>
  );
}
