import { teamActions } from "@fungi.computer/agar/settings/team";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import {
  SettingsGroup,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { useQuestion } from "../shared/use-question.js";
import { teamKeys } from "./keys.js";

const queryKey = teamKeys.agentsWithoutMaker();

/** Shown only when it matters: Agents left behind by somebody who left. */
export function AgentsWithoutMaker() {
  const settings = useSettings();
  const cache = useQueryClient();
  const list = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      settings.run(teamActions.agentsWithoutMaker, {}, { signal }),
  });
  const takeOver = useQuestion(teamActions.takeOverAgent, {
    done: "The Agent now works for you.",
    failed: "The Agent wasn't taken over",
    onDone: () => cache.invalidateQueries({ queryKey }),
  });
  if (list.error === null && !list.data?.agents.length) return null;
  return (
    <SettingsGroup
      title="Agents whose maker left"
      note="They keep working, but can't publish Sites or fork Apps until an owner or admin takes them over."
    >
      <LoadState name="Agents whose maker left" query={list} />
      {list.data === undefined ? null : (
        <DataList density="compact" aria-label="Agents whose maker left">
          {list.data.agents.map(({ agentId, name }) => (
            <SettingsRow
              key={agentId}
              title={name}
              end={
                <Button
                  size="xs"
                  variant="outline"
                  disabled={takeOver.isPending}
                  aria-label={`Take over ${name}`}
                  onClick={() => {
                    takeOver.mutate({ agentId });
                  }}
                >
                  Take over
                </Button>
              }
            />
          ))}
        </DataList>
      )}
    </SettingsGroup>
  );
}
