import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as z from "zod";
import {
  channelsActions,
  type SettingsDiscordChannel,
} from "@fungi.computer/agar/settings/channels";
import { failureMessage } from "@fungi.computer/agar/errors";
import { Button } from "@fungi.computer/caps/components/button";
import {
  RadioGroup,
  RadioGroupCard,
} from "@fungi.computer/caps/components/radio-group";
import { toast } from "@fungi.computer/caps/components/toaster";
import { WORKBENCH_NOTICES } from "@fungi.computer/tourtois/website-channels";
import { useSettings } from "../../settings.js";
import { listKey } from "./keys.js";

const labels = {
  off: "Following off",
  "notice-pending": "Reading notice pending — intake off",
  "notice-failed": "Reading notice failed — check following before retrying",
  connecting: "Connecting — message content not yet confirmed",
  connected: "Reading selected channel",
  disconnected: "Disconnected",
  "content-denied": "Message content denied",
  "history-gap": "History gap — some messages could not be recovered",
  paused: "Reading paused",
};

const halted = {
  team_suspended: "Team suspended, not answering",
  no_credit: "No credit, not answering",
  daily_limit:
    "Daily answer limit reached; new questions are paused until a place opens in the next 24 hours.",
};

/** What the row says now: why it is silent, or how the channel stands. */
function statusLine(
  binding: SettingsDiscordChannel["binding"],
  status: keyof typeof labels,
): string {
  const silent =
    binding.followHalted === undefined
      ? undefined
      : halted[binding.followHalted];
  if (binding.followWaiting !== undefined)
    return `${silent ?? "Paused"}, ${String(binding.followWaiting)} waiting`;
  return silent ?? labels[status];
}

/** Permission and transport health are distinct; enabled never means connected. */
export function DiscordFollow({
  binding,
}: Readonly<{
  binding: SettingsDiscordChannel["binding"];
}>) {
  const settings = useSettings();
  const cache = useQueryClient();
  const open = useMutation({
    mutationFn: () =>
      settings.ask(channelsActions.discordFollow, {
        bindingId: binding.bindingId,
      }),
    onSuccess: async (answer) => {
      if (answer.outcome === "refused" || answer.outcome === "unconfirmed")
        toast.error(answer.reason, {
          toasterId: WORKBENCH_NOTICES,
          closeButton: true,
        });
      await cache.invalidateQueries({ queryKey: listKey });
    },
    onError: (cause) => {
      toast.error(failureMessage("Couldn't open following settings", cause), {
        toasterId: WORKBENCH_NOTICES,
        closeButton: true,
      });
    },
  });
  const status =
    binding.lifecycle === "suspended"
      ? "paused"
      : (binding.followStatus ??
        (binding.follow?.enabled ? "connecting" : "off"));
  // The shared bot cannot read ordinary messages, so nothing is offered for it.
  if (binding.selector.applicationId === undefined) return null;
  return (
    <>
      <span role="status">{statusLine(binding, status)}</span>
      {settings.identity.role === "Owner" &&
      settings.offers(channelsActions.discordFollow) &&
      binding.selector.threadId == null ? (
        <Button
          size="xs"
          variant="outline"
          disabled={open.isPending}
          onClick={() => {
            open.mutate();
          }}
        >
          {binding.follow?.enabled ? "Following settings" : "Follow channel"}
        </Button>
      ) : null}
    </>
  );
}

const approvals = z.enum(["required", "automatic"]);
const triggers = z.enum(["questions", "every"]);

/** The Team owner's two choices for a followed channel, one click each. */
export function DiscordAnswers({
  binding,
}: Readonly<{ binding: SettingsDiscordChannel["binding"] }>) {
  const settings = useSettings();
  const cache = useQueryClient();
  const choose = useMutation({
    mutationFn: (
      follow: NonNullable<SettingsDiscordChannel["binding"]["follow"]>,
    ) =>
      settings.run(channelsActions.setDiscordFollow, {
        bindingId: binding.bindingId,
        expectedVersion: binding.authorityVersion,
        follow,
      }),
    onError: (cause) => {
      toast.error(failureMessage("Couldn't change how it answers", cause), {
        toasterId: WORKBENCH_NOTICES,
        closeButton: true,
      });
    },
    // A failed change may still have turned following off: read again.
    onSettled: async () => {
      await cache.invalidateQueries({ queryKey: listKey });
    },
  });
  const { follow, followAnswered } = binding;
  if (
    follow?.enabled !== true ||
    settings.identity.role !== "Owner" ||
    !settings.offers(channelsActions.setDiscordFollow)
  )
    return null;
  return (
    <div className="tourtois-settings-group-body grid gap-sm">
      <RadioGroup
        aria-label="Who approves answers"
        orientation="horizontal"
        disabled={choose.isPending}
        value={follow.approval}
        onValueChange={(value) => {
          choose.mutate({ ...follow, approval: approvals.parse(value) });
        }}
      >
        <RadioGroupCard
          value="required"
          density="compact"
          title="Asks me first"
          description="Each reply waits until you approve it."
        />
        <RadioGroupCard
          value="automatic"
          density="compact"
          title="Answers by itself"
          description="Replies are posted without asking you."
        />
      </RadioGroup>
      <RadioGroup
        aria-label="Which messages get an answer"
        orientation="horizontal"
        disabled={choose.isPending}
        value={follow.trigger ?? "questions"}
        onValueChange={(value) => {
          choose.mutate({ ...follow, trigger: triggers.parse(value) });
        }}
      >
        <RadioGroupCard
          value="questions"
          density="compact"
          title="Only questions and mentions"
          description="Any message with a “?” (small talk too), an @mention of the bot or a reply to it. Replies to other people are left alone."
        />
        <RadioGroupCard
          value="every"
          density="compact"
          title="Every message"
          description="Every message is read and may get an answer. Each one uses credit."
        />
      </RadioGroup>
      {followAnswered === undefined ? null : (
        <p className="text-sm">
          {followAnswered === 1
            ? "1 reply posted"
            : `${String(followAnswered)} replies posted`}{" "}
          in the last 24 hours.
        </p>
      )}
    </div>
  );
}
