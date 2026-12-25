import { teamActions } from "@fungi.computer/agar/settings/team";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import {
  SettingsGroup,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { notice } from "../shared/notice.js";
import { teamKeys } from "./keys.js";

const queryKey = teamKeys.archivedAgents();

/** Archived Agents stay out of every other list; here they come back. */
export function ArchivedAgents() {
  const settings = useSettings();
  const cache = useQueryClient();
  const list = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      settings.run(teamActions.archivedAgents, {}, { signal }),
  });
  const restore = useMutation({
    mutationFn: (agent: { agentId: string; name: string }) =>
      settings.run(teamActions.restoreAgent, { agentId: agent.agentId }),
    onSuccess: async (_result, { name }) => {
      notice.done(`${name} is back.`);
      await cache.invalidateQueries({ queryKey });
    },
    onError: (cause, { name }) => {
      notice.failed(`${name} wasn't restored`, cause);
    },
  });
  // Most Teams never archive one, and an empty box would only take room.
  if (list.error === null && !list.data?.agents.length) return null;
  return (
    <SettingsGroup
      title="Archived Agents"
      note="They keep their conversations but start no new work. The person who made one, or a Team owner or admin, can restore it."
    >
      <LoadState name="Archived Agents" query={list} />
      {list.data === undefined ? null : (
        <DataList density="compact" aria-label="Archived Agents">
          {list.data.agents.map((agent) => (
            <SettingsRow
              key={agent.agentId}
              title={agent.name}
              end={
                agent.mayRestore ? (
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={restore.isPending}
                    aria-label={`Restore ${agent.name}`}
                    onClick={() => {
                      restore.mutate(agent);
                    }}
                  >
                    Restore
                  </Button>
                ) : null
              }
            />
          ))}
        </DataList>
      )}
    </SettingsGroup>
  );
}
