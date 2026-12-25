import { sellingActions } from "@fungi.computer/agar/settings/selling";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { SettingsConfirm } from "@fungi.computer/tourtois/settings-confirm";
import {
  SettingsGroup,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { notice } from "../shared/notice.js";
import { supportAddress } from "../shared/support.js";
import { sellableAppsQuery, offerQuery } from "./queries.js";

const words = {
  "take-off": {
    done: "The App is off the Bazaar.",
    failed: "The App wasn't taken off the Bazaar",
  },
  "put-back": {
    done: "The App is on the Bazaar again.",
    failed: "The App wasn't put back on the Bazaar",
  },
} as const;

/**
 * Whether this Team's App is on the Bazaar, and the way off it. It shows only
 * for an App the Team once listed. An admin may take it off; the owner, who
 * sells for the Team, may also put it back.
 */
export function BazaarOffer({ appId }: { appId: string }) {
  const settings = useSettings();
  const cache = useQueryClient();
  const query = offerQuery(settings, appId);
  const current = useQuery(query);
  const [asking, setAsking] = useState(false);
  const change = useMutation({
    mutationFn: (kind: keyof typeof words) =>
      settings.run(
        kind === "take-off" ? sellingActions.takeOff : sellingActions.putBack,
        { appId },
      ),
    onSuccess: (_done, kind) => {
      notice.done(words[kind].done);
    },
    onError: (cause, kind) => {
      notice.failed(words[kind].failed, cause);
    },
    // Also after a failure: a lost answer may have changed it.
    onSettled: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: query.queryKey }),
        cache.invalidateQueries({
          queryKey: sellableAppsQuery(settings).queryKey,
        }),
      ]),
  });
  const offer = current.data?.offer ?? null;
  if (offer === null)
    return current.isError ? (
      <LoadState name="This App's place on the Bazaar" query={current} />
    ) : null;
  const listed = offer.status === "listed";
  const mayPutBack = settings.offers(sellingActions.putBack);
  return (
    <SettingsGroup title="On the Bazaar">
      <DataList density="compact" aria-label="On the Bazaar">
        <SettingsRow
          title={listed ? "Anyone can get this App" : "Nobody new can get it"}
          detail={
            listed
              ? "If you take it off, people keep it."
              : offer.removedByModeration
                ? "Fungi took it off. Newer versions can't be listed either."
                : mayPutBack
                  ? "Everyone who has it keeps it."
                  : "Everyone who has it keeps it. The Team's owner can put it back."
          }
          end={
            listed || (mayPutBack && !offer.removedByModeration) ? (
              <Button
                size="xs"
                variant="outline"
                disabled={change.isPending}
                onClick={() => {
                  setAsking(true);
                }}
              >
                {listed ? "Take off the Bazaar" : "Put back on the Bazaar"}
              </Button>
            ) : undefined
          }
        />
      </DataList>
      {offer.removedByModeration ? (
        <p className="tourtois-settings-empty">
          If you think this is a mistake, write to{" "}
          <a href={`mailto:${supportAddress}`}>{supportAddress}</a>.
        </p>
      ) : null}
      <SettingsConfirm
        open={asking}
        title={
          listed
            ? `Take ${offer.name} off the Bazaar?`
            : `Put ${offer.name} back on the Bazaar?`
        }
        description={
          listed
            ? "Nobody new can get it. Teams that have it keep it, subscriptions go on, and a checkout already open can still be paid. The Team's owner can put it back."
            : "Anyone can find it and get it again, at the price and with the text it had."
        }
        confirmLabel={listed ? "Take off" : "Put back"}
        busy={change.isPending}
        onClose={() => {
          setAsking(false);
        }}
        onConfirm={() => {
          change.mutate(listed ? "take-off" : "put-back");
        }}
      />
    </SettingsGroup>
  );
}
