import { SettingsRefusal } from "@fungi.computer/agar/settings";
import { billingActions } from "@fungi.computer/agar/settings/billing";
import { teamActions } from "@fungi.computer/agar/settings/team";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { DropdownMenuItem } from "@fungi.computer/caps/components/dropdown-menu";
import { Input } from "@fungi.computer/caps/components/input";
import { Status } from "@fungi.computer/caps/components/status";
import { SettingsConfirm } from "@fungi.computer/tourtois/settings-confirm";
import {
  SettingsEmpty,
  SettingsGroup,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import type * as z from "zod";
import { useSettings } from "../../settings.js";
import { centsMoney } from "../billing/money.js";
import { proPaymentFailed, subscriptionEnded } from "../billing/plan-card.js";
import { billingKey } from "../billing/queries.js";
import { useBillingQuestion } from "../billing/use-billing-question.js";
import { LoadState } from "../shared/load-state.js";
import { failed, notice } from "../shared/notice.js";
import { useReplayKey } from "../shared/replay-key.js";
import { RowActions } from "../shared/row-actions.js";
import { supportAddress } from "../shared/support.js";
import { teamKeys } from "./keys.js";

type Delivery = z.output<typeof teamActions.invite.output>["delivery"];
type Invitation = z.output<
  typeof teamActions.invitations.output
>["invitations"][number];
const queryKey = teamKeys.invitations();

/** What the person hears once the invitation is saved. */
const deliveryWords = {
  sent: "Invitation sent.",
  pending: "The invitation is saved. Its email isn't out yet: send it again.",
  "mail-paused":
    "We can't send email right now. The invitation is saved and goes out as soon as we can.",
  // The same for every address, so it does not show who has an account.
  "mail-held":
    "The invitation is saved. Email to addresses that are new here is on hold: if this one is new, it goes out as soon as we can.",
  "mail-waiting":
    "The invitation is saved. Its email is delayed, and we keep trying.",
  "mail-rejected":
    "The invitation is saved, but our mail provider refused its email. Check the address and send it again.",
  "mail-expired":
    "The invitation is saved, but its email ran out of time before it went out. Send it again.",
  "mail-unconfigured":
    "The invitation is saved, but this Hub has no email set up, so no email goes out.",
} as const satisfies Record<Delivery, string>;

/** Why a row's email is not out. */
const unsentWords = {
  paused: "we can't send email right now",
  waiting: "delayed, we keep trying",
  rejected: "our mail provider refused it",
  expired: "it ran out of time",
  unconfigured: "this Hub has no email set up",
} as const satisfies Record<NonNullable<Invitation["unsent"]>, string>;

/** Say what became of the email; one that will never go out is an error. */
function sayDelivery(delivery: Delivery, more = "") {
  const words = `${deliveryWords[delivery]}${more}`;
  if (
    delivery === "mail-rejected" ||
    delivery === "mail-expired" ||
    delivery === "mail-unconfigured"
  )
    notice.unknown(words);
  else notice.done(words);
}

// The same whether or not the address has an account.
const noInviteWords =
  "You have no invites left. If they already use Fungi they can join now; if they're new, they can join once you have an invite. Your account's Invites page shows your invites.";

/** These answers are final; after any other failure the same request is retried. */
const final = (cause: unknown) =>
  cause instanceof SettingsRefusal &&
  ([400, 403, 404, 409].includes(cause.status) ||
    cause.code === "invitation_address_limit" ||
    cause.code === "invitee_cooldown");

/** Why the Team's plan has no room for one more person; null while it has. */
export type FullPlan = Readonly<{
  title: string;
  detail?: string;
  /** What the person here can do about it. */
  next: "upgrade" | "billing" | "nothing";
  /** What the upgrade button says, where "Start a plan" is not it. */
  action?: string;
  /** Reads the plan again, where a read of it failed. */
  retry?: () => void;
}>;

export function useFullPlan(): FullPlan | null {
  const settings = useSettings();
  const plan = useQuery({
    queryKey: billingKey("plan"),
    queryFn: ({ signal }) => settings.run(billingActions.plan, {}, { signal }),
    enabled: settings.offers(billingActions.plan),
  });
  // Without an answer the form stays: the host still refuses one too many.
  const crowded =
    plan.data !== undefined && plan.data.members >= plan.data.memberLimit
      ? plan.data
      : null;
  // A token holding pays for one seat; with no subscription, there is that one.
  const heldAlone =
    crowded !== null && crowded.coveredSeats > 0 && crowded.paidSeats === 0;
  const full = crowded?.plan === "free" || heldAlone;
  const subscription = useQuery({
    queryKey: billingKey("subscription"),
    queryFn: ({ signal }) =>
      settings.run(billingActions.subscription, {}, { signal }),
    enabled: full,
  });
  const available = useQuery({
    queryKey: billingKey("availability"),
    queryFn: ({ signal }) =>
      settings.run(billingActions.availability, {}, { signal }),
    enabled: full,
  });
  // A paid plan holds the most people, so Billing has nothing to offer here.
  if (crowded?.plan === "pro" && !heldAlone)
    return {
      title: `Your Team is full: your plan has room for ${String(crowded.memberLimit)} people.`,
      detail: `Remove somebody to invite someone else, or write to ${supportAddress} for more room.`,
      next: "nothing",
    };
  if (!full) return null;
  const title = heldAlone
    ? "Your token holding covers one person."
    : "Pay as you go is for one person.";
  const toInvite = heldAlone
    ? `Add a seat for ${centsMoney(crowded.pricing.seatUsd)} a month`
    : "Start a plan";
  const owner = settings.offers(billingActions.upgrade);
  const current = subscription.data;
  // A Team whose plan payment failed has a plan already, and needs a card.
  if (current !== undefined && proPaymentFailed(current))
    return {
      title: heldAlone
        ? "Your plan payment didn't go through, so your paid seats are paused."
        : "Your plan is paused: its payment failed.",
      detail: heldAlone
        ? `Your token holding still covers the owner's seat; ${owner ? "" : "the Team owner can "}update the card to invite people again.`
        : owner
          ? "Update the card to invite people again."
          : "The Team owner can update the card to invite people again.",
      next: owner ? "billing" : "nothing",
    };
  if (subscription.isPending || (owner && available.isPending))
    return { title: "Reading your plan…", next: "nothing" };
  if (!owner)
    return {
      title,
      detail: heldAlone
        ? `The Team owner can add a seat for ${centsMoney(crowded.pricing.seatUsd)} a month to invite people.`
        : "The Team owner can start a plan to invite people.",
      next: "nothing",
    };
  // A read that failed says nothing about room, so it is not told as that.
  const unread =
    (current === undefined ? subscription.error : null) ??
    (available.data === undefined ? available.error : null);
  if (unread !== null)
    return {
      title,
      detail: failed("Your plan couldn't be read", unread),
      next: "nothing",
      retry: () => {
        void subscription.refetch();
        void available.refetch();
      },
    };
  const free =
    current === null || (current !== undefined && subscriptionEnded(current));
  if (free && available.data?.subscriptionCheckout === false)
    return {
      title,
      detail: "Upgrading is unavailable right now.",
      next: "billing",
    };
  if (free && available.data !== undefined) {
    const upgrade = {
      title,
      detail: `${toInvite} to invite people.`,
      next: "upgrade" as const,
    };
    return heldAlone ? { ...upgrade, action: "Add a seat" } : upgrade;
  }
  return {
    title: "Your plan has no room for more people yet.",
    detail: "Billing shows where your plan stands.",
    next: "billing",
  };
}

/** Says before anybody types an address that the plan has no room for them. */
export function NoRoomToInvite({
  plan: { title, detail, next, retry, action },
  onBilling,
}: {
  plan: FullPlan;
  onBilling: () => void;
}) {
  const upgrade = useBillingQuestion(
    billingActions.upgrade,
    "The upgrade couldn't be started",
  );
  return (
    <DataList density="compact" aria-label="Invite a teammate">
      <SettingsRow
        title={title}
        detail={detail}
        end={
          retry !== undefined ? (
            <Button size="xs" variant="outline" onClick={retry}>
              Try again
            </Button>
          ) : next === "upgrade" ? (
            <Button
              size="xs"
              variant="primary"
              loading={upgrade.isPending}
              onClick={() => {
                upgrade.mutate({});
              }}
            >
              {action ?? "Start a plan"}
            </Button>
          ) : next === "billing" ? (
            <Button size="xs" variant="primary" onClick={onBilling}>
              Open Billing
            </Button>
          ) : undefined
        }
      />
    </DataList>
  );
}

/** Invite one person by email, repeating the same request until it is sent. */
export function InviteForm({ onBilling }: { onBilling: () => void }) {
  const settings = useSettings();
  const cache = useQueryClient();
  const pending = useReplayKey<{ email: string }>();
  const [email, setEmail] = useState("");
  const invite = useMutation({
    mutationFn: async (recipient: string) => {
      const command = pending.begin({ email: recipient });
      try {
        const sent = await settings.run(
          teamActions.invite,
          { email: command.email },
          { requestId: command.requestId },
        );
        if (sent.delivery !== "pending") pending.clear();
        return sent;
      } catch (cause) {
        if (final(cause)) pending.clear();
        throw cause;
      }
    },
    onSuccess: async ({ delivery }) => {
      // A refused address stays in the field, to be put right.
      if (delivery !== "pending" && delivery !== "mail-rejected") setEmail("");
      sayDelivery(delivery);
      await cache.invalidateQueries({ queryKey });
    },
    onError: async (cause) => {
      notice.failed("The invitation wasn't sent", cause);
      // The plan filled up since it was read: say so in place of the form.
      if (cause instanceof SettingsRefusal && cause.code === "plan_limit")
        await cache.invalidateQueries({ queryKey: billingKey("plan") });
    },
  });
  const full =
    invite.error instanceof SettingsRefusal &&
    invite.error.code === "plan_limit";
  // Nobody knows yet whether it went out, so only the same request may follow.
  const waiting = !invite.isPending && pending.current !== null;
  return (
    <DataList density="compact" aria-label="Invite a teammate">
      <SettingsRow
        title="Invite by email"
        detail="People you invite can see this Team's Agents, chats, Computers and files."
        end={
          <form
            className="tourtois-settings-row-form"
            onSubmit={(event) => {
              event.preventDefault();
              invite.mutate(email.trim());
            }}
          >
            <Input
              type="email"
              required
              aria-label="Recipient email"
              placeholder="you@example.com"
              autoComplete="email"
              value={email}
              disabled={invite.isPending || waiting}
              onChange={(event) => {
                setEmail(event.currentTarget.value);
              }}
            />
            {full ? (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={onBilling}
              >
                See your plan
              </Button>
            ) : null}
            <Button
              type="submit"
              size="xs"
              variant="primary"
              loading={invite.isPending}
              disabled={invite.isPending || email.trim() === ""}
            >
              {waiting ? "Send again" : "Send invitation"}
            </Button>
          </form>
        }
      />
      {invite.data?.noInviteLeft === true ? (
        <p role="status" className="tourtois-settings-empty">
          {noInviteWords}
        </p>
      ) : null}
    </DataList>
  );
}

function InvitationRow({ invitation }: { invitation: Invitation }) {
  const settings = useSettings();
  const cache = useQueryClient();
  const pending = useReplayKey<{ operation: "resend" | "revoke" }>();
  const [confirming, setConfirming] = useState(false);
  const { email, invitationId, unsent, state } = invitation;
  const action = useMutation({
    mutationFn: async (operation: "resend" | "revoke") => {
      const command = pending.begin({ operation });
      try {
        const sent = await settings.run(
          command.operation === "resend"
            ? teamActions.resendInvitation
            : teamActions.revokeInvitation,
          { invitationId },
          { requestId: command.requestId },
        );
        if (sent.delivery !== "pending") pending.clear();
        return sent;
      } catch (cause) {
        if (final(cause)) pending.clear();
        throw cause;
      }
    },
    onSuccess: async ({ delivery, noInviteLeft }, operation) => {
      if (operation === "resend")
        sayDelivery(delivery, noInviteLeft ? ` ${noInviteWords}` : "");
      else notice.done(`The invitation for ${email} no longer works.`);
      await cache.invalidateQueries({ queryKey });
    },
    onError: (cause, operation) => {
      notice.failed(
        operation === "resend"
          ? "The invitation wasn't sent again"
          : "The invitation wasn't revoked",
        cause,
      );
    },
  });
  const unfinished = pending.current?.operation;
  const open = state === "pending";
  const expires = `Expires ${new Date(invitation.expiresAt).toLocaleDateString()}`;
  return (
    <SettingsRow
      title={email}
      detail={
        open && unsent !== null
          ? `Not sent: ${unsentWords[unsent]}. ${expires}`
          : expires
      }
      end={
        <>
          <Status
            size="compact"
            tone={open ? (unsent === null ? "info" : "warning") : "neutral"}
            label={
              open
                ? unsent === null
                  ? "Pending"
                  : "Not sent"
                : state.charAt(0).toUpperCase() + state.slice(1)
            }
          />
          {open || unfinished !== undefined ? (
            <RowActions label={`Actions for ${email}`}>
              <DropdownMenuItem
                disabled={action.isPending || unfinished === "revoke"}
                onClick={() => {
                  action.mutate("resend");
                }}
              >
                Send again
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={action.isPending || unfinished === "resend"}
                onClick={() => {
                  // A revocation already agreed to only has to finish.
                  if (unfinished === "revoke") action.mutate("revoke");
                  else setConfirming(true);
                }}
              >
                {unfinished === "revoke" ? "Finish revoking" : "Revoke"}
              </DropdownMenuItem>
            </RowActions>
          ) : null}
          <SettingsConfirm
            open={confirming}
            title={`Revoke the invitation for ${email}?`}
            description="The link in their email stops working. You can send them a new invitation."
            confirmLabel="Revoke invitation"
            busy={action.isPending}
            onClose={() => {
              setConfirming(false);
            }}
            onConfirm={() => {
              action.mutate("revoke");
            }}
          />
        </>
      }
    />
  );
}

/** Every invitation this Team sent, with sending again and revoking. */
export function TeamInvitations() {
  const settings = useSettings();
  const list = useInfiniteQuery({
    queryKey,
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) =>
      settings.run(
        teamActions.invitations,
        pageParam === "" ? {} : { cursor: pageParam },
        { signal },
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
  const entries = list.data?.pages.flatMap((page) => page.invitations) ?? [];
  return (
    <SettingsGroup title="Invitations">
      <LoadState name="Your invitations" query={list} />
      {list.data === undefined ? null : (
        <DataList density="compact" aria-label="Sent invitations">
          {entries.length === 0 ? (
            <SettingsEmpty>No invitations yet.</SettingsEmpty>
          ) : (
            entries.map((invitation) => (
              <InvitationRow
                key={invitation.invitationId}
                invitation={invitation}
              />
            ))
          )}
        </DataList>
      )}
      {list.hasNextPage ? (
        <Button
          size="xs"
          variant="ghost"
          loading={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          More invitations
        </Button>
      ) : null}
    </SettingsGroup>
  );
}
