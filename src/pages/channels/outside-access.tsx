import { useMutation, useQueryClient } from "@tanstack/react-query";
import { channelsActions } from "@fungi.computer/agar/settings/channels";
import { failureMessage } from "@fungi.computer/agar/errors";
import { Button } from "@fungi.computer/caps/components/button";
import { toast } from "@fungi.computer/caps/components/toaster";
import { WORKBENCH_NOTICES } from "@fungi.computer/tourtois/website-channels";
import { useSettings } from "../../settings.js";
import { listKey } from "./keys.js";

/** Settings may point at a channel, but only the host lets a person choose. */
export function ChannelAccess({
  bindingId,
  provider,
}: Readonly<{
  bindingId: string;
  provider: "web" | "discord" | "event";
}>) {
  const settings = useSettings();
  const cache = useQueryClient();
  const ask = useMutation({
    mutationFn: () =>
      settings.ask(channelsActions.outsideAccess, { bindingId, provider }),
    onSuccess: async (answer) => {
      if (answer.outcome === "refused" || answer.outcome === "unconfirmed")
        toast.error(answer.reason, {
          toasterId: WORKBENCH_NOTICES,
          closeButton: true,
        });
      await cache.invalidateQueries({ queryKey: listKey });
    },
    onError: (cause) => {
      toast.error(failureMessage("Couldn't open channel access", cause), {
        toasterId: WORKBENCH_NOTICES,
        closeButton: true,
      });
    },
  });
  if (
    settings.identity.role !== "Owner" ||
    !settings.offers(channelsActions.outsideAccess)
  )
    return provider === "discord" ? (
      <DiscordPeople bindingId={bindingId} />
    ) : null;
  return (
    <>
      {provider === "discord" ? <DiscordPeople bindingId={bindingId} /> : null}
      <Button
        size="sm"
        variant="outline"
        disabled={ask.isPending}
        onClick={() => {
          ask.mutate();
        }}
      >
        Change outside access
      </Button>
    </>
  );
}

/** Unlike outside tool ceilings, person policy belongs to every current channel manager. */
function DiscordPeople({ bindingId }: Readonly<{ bindingId: string }>) {
  const settings = useSettings();
  const ask = useMutation({
    mutationFn: () =>
      settings.ask(channelsActions.discordPeople, { bindingId }),
    onSuccess: (answer) => {
      if (answer.outcome === "refused" || answer.outcome === "unconfirmed")
        toast.error(answer.reason, {
          toasterId: WORKBENCH_NOTICES,
          closeButton: true,
        });
    },
    onError: (cause) => {
      toast.error(failureMessage("Couldn't open Discord people", cause), {
        toasterId: WORKBENCH_NOTICES,
        closeButton: true,
      });
    },
  });
  if (!settings.offers(channelsActions.discordPeople)) return null;
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={ask.isPending}
      onClick={() => {
        ask.mutate();
      }}
    >
      Block or unblock people
    </Button>
  );
}
