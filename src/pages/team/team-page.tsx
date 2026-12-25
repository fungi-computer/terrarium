import { teamActions } from "@fungi.computer/agar/settings/team";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { DropdownMenuItem } from "@fungi.computer/caps/components/dropdown-menu";
import { Select } from "@fungi.computer/caps/components/select";
import { Status } from "@fungi.computer/caps/components/status";
import { SettingsConfirm } from "@fungi.computer/tourtois/settings-confirm";
import {
  SettingsGroup,
  SettingsPageHead,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type UseInfiniteQueryResult,
} from "@tanstack/react-query";
import { useRef, useState } from "react";
import type * as z from "zod";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { copyText, notice } from "../shared/notice.js";
import { RowActions } from "../shared/row-actions.js";
import { newRequestId } from "../shared/request-id.js";
import { useQuestion } from "../shared/use-question.js";
import { AgentsWithoutMaker } from "./agents-without-maker.js";
import { ArchivedAgents } from "./archived-agents.js";
import { TeamHistory } from "./history.js";
import {
  InviteForm,
  NoRoomToInvite,
  TeamInvitations,
  useFullPlan,
} from "./invitations.js";
import { NameAndAddress } from "./name-and-address.js";
import { roleNames } from "./role-names.js";
import { teamKeys } from "./keys.js";

type Member = z.output<typeof teamActions.members.output>["members"][number];
const membersKey = teamKeys.members();
const roleOutcomes = { admin: "an admin", member: "a member" } as const;
const roleSentences = {
  Owner: "You are an owner",
  Admin: "You are an admin",
  Member: "You are a member",
} as const;

const label = (member: Member) =>
  member.name ?? member.email ?? "Account unavailable";

/** The Team page: what it is called, who is in it and what changed. */
export function TeamPage({ onBilling }: { onBilling: () => void }) {
  const settings = useSettings();
  const { role } = settings.identity;
  const manages = settings.offers(teamActions.members);
  const members = useInfiniteQuery({
    queryKey: membersKey,
    initialPageParam: "",
    queryFn: ({ pageParam, signal }) =>
      settings.run(
        teamActions.members,
        pageParam === "" ? {} : { cursor: pageParam },
        { signal },
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: manages,
    retry: false,
  });
  const entries = members.data?.pages.flatMap((page) => page.members) ?? [];
  const names = new Map(entries.map((entry) => [entry.userId, label(entry)]));
  return (
    <section className="tourtois-settings-stack" aria-label="Team">
      <SettingsPageHead
        title="Team"
        intro="The people sharing your Apps, Agents and Computers."
        action={
          role === null ? undefined : (
            <Status size="compact" tone="success" label={roleSentences[role]} />
          )
        }
      />
      <NameAndAddress />
      {manages ? (
        <Members query={members} entries={entries} onBilling={onBilling} />
      ) : (
        <SettingsGroup title="Members">
          <p className="tourtois-settings-empty">
            Owners and admins see and manage the members of this Team.
          </p>
        </SettingsGroup>
      )}
      {manages ? <TeamInvitations /> : null}
      {settings.offers(teamActions.teamHistory) ? (
        <TeamHistory who={(userId) => names.get(userId) ?? userId} />
      ) : null}
      {settings.offers(teamActions.agentsWithoutMaker) ? (
        <AgentsWithoutMaker />
      ) : null}
      {settings.offers(teamActions.archivedAgents) ? <ArchivedAgents /> : null}
      {role === "Owner" ? <CloseTeam /> : <LeaveTeam />}
    </section>
  );
}

function Members({
  query,
  entries,
  onBilling,
}: {
  query: Pick<
    UseInfiniteQueryResult,
    | "isPending"
    | "error"
    | "refetch"
    | "hasNextPage"
    | "isFetchingNextPage"
    | "fetchNextPage"
  >;
  entries: readonly Member[];
  onBilling: () => void;
}) {
  const [inviting, setInviting] = useState(false);
  const fullPlan = useFullPlan();
  return (
    <SettingsGroup
      title="Members"
      aside={
        fullPlan !== null ? undefined : (
          <Button
            size="xs"
            variant={inviting ? "ghost" : "primary"}
            onClick={() => {
              setInviting((open) => !open);
            }}
          >
            {inviting ? "Cancel" : "Invite member"}
          </Button>
        )
      }
    >
      {fullPlan !== null ? (
        <NoRoomToInvite plan={fullPlan} onBilling={onBilling} />
      ) : inviting ? (
        <InviteForm onBilling={onBilling} />
      ) : null}
      <LoadState name="Your members" query={query} />
      {entries.length > 0 ? (
        <DataList density="compact" aria-label="Team members">
          {entries.map((member) => (
            <MemberRow key={member.userId} member={member} />
          ))}
        </DataList>
      ) : null}
      {query.hasNextPage ? (
        <Button
          size="xs"
          variant="ghost"
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          More members
        </Button>
      ) : null}
    </SettingsGroup>
  );
}

function MemberRow({ member }: { member: Member }) {
  const settings = useSettings();
  const cache = useQueryClient();
  const [removing, setRemoving] = useState(false);
  /** A retry finishes the removal that already began. */
  const removal = useRef<string | null>(null);
  const { userId, role } = member;
  const name = label(member);
  const refresh = () => cache.invalidateQueries({ queryKey: membersKey });
  const remove = useMutation({
    mutationFn: () => {
      removal.current ??= newRequestId();
      return settings.run(
        teamActions.removeMember,
        { userId },
        { requestId: removal.current },
      );
    },
    onSuccess: async ({ finished }) => {
      notice.done(
        finished
          ? `${name} is no longer in this Team.`
          : `${name} is no longer in this Team. Their open windows close in a moment.`,
      );
      await refresh();
    },
    onError: async (cause) => {
      notice.failed(`${name} wasn't removed`, cause);
      // Somebody else may have removed them, or changed who may.
      await refresh();
    },
  });
  const change = useMutation({
    mutationFn: (next: "admin" | "member") =>
      settings.run(teamActions.setRole, { userId, role: next }),
    onSuccess: async (_result, next) => {
      notice.done(`${name} is now ${roleOutcomes[next]}.`);
      await refresh();
    },
    onError: (cause) => {
      notice.failed("The role wasn't changed", cause);
    },
  });
  const transfer = useQuestion(teamActions.transfer, {
    done: `${name} now owns this Team. You remain an admin.`,
    failed: "The Team wasn't transferred",
    onDone: refresh,
  });
  const busy = remove.isPending || change.isPending || transfer.isPending;
  const owner = settings.offers(teamActions.transfer);
  const changeable = owner && role !== "owner";
  // Only the owner may remove an admin.
  const removable = role === "member" || (role === "admin" && owner);
  return (
    <SettingsRow
      title={name}
      detail={member.name === null ? undefined : member.email}
      end={
        <>
          <small className="tourtois-settings-row-date">
            {member.joinedAt === null
              ? null
              : `Joined ${new Date(member.joinedAt).toLocaleDateString()}`}
          </small>
          {changeable ? (
            <span className="tourtois-settings-row-select">
              <Select
                aria-label={`Role for ${name}`}
                value={role}
                disabled={busy}
                onChange={(event) => {
                  change.mutate(
                    event.currentTarget.value === "admin" ? "admin" : "member",
                  );
                }}
              >
                <option value="admin">Admin</option>
                <option value="member">Member</option>
              </Select>
            </span>
          ) : (
            <span className="tourtois-settings-row-select tourtois-settings-row-value">
              {roleNames[role]}
            </span>
          )}
          <RowActions label={`Actions for ${name}`}>
            <DropdownMenuItem
              onClick={() => void copyText(userId, "Member ID")}
            >
              Copy member ID
            </DropdownMenuItem>
            {removable ? (
              <DropdownMenuItem
                disabled={busy}
                onClick={() => {
                  setRemoving(true);
                }}
              >
                Remove member
              </DropdownMenuItem>
            ) : null}
            {changeable ? (
              <DropdownMenuItem
                disabled={busy}
                onClick={() => {
                  transfer.mutate({ userId });
                }}
              >
                Transfer ownership
              </DropdownMenuItem>
            ) : null}
          </RowActions>
          {removing ? (
            <SettingsConfirm
              open
              title={`Remove ${name}?`}
              description="This ends their access now. It also ends their Team keys, personal model keys, sign-ins to services, Git connections and attached machines, and stops Workflows and schedules they started. Their own data in Apps is deleted and does not come back with a new invitation. The Team keeps its chats, Agents, Computers, Sites and Apps."
              confirmLabel="Remove member"
              busy={busy}
              onClose={() => {
                setRemoving(false);
              }}
              onConfirm={() => {
                remove.mutate();
              }}
            />
          ) : null}
        </>
      }
    />
  );
}

/** The host asks, and then leaves a desktop that is no longer theirs. */
function LeaveTeam() {
  const leave = useQuestion(teamActions.leave, {
    failed: "You didn't leave the Team",
  });
  return (
    <SettingsGroup title="Leave this Team">
      <DataList density="compact" aria-label="Leave this Team">
        <SettingsRow
          title="Leave Team"
          detail="An owner or admin has to invite you again to rejoin."
          end={
            <Button
              size="xs"
              variant="outline"
              disabled={leave.isPending}
              onClick={() => {
                leave.mutate({});
              }}
            >
              Leave Team
            </Button>
          }
        />
      </DataList>
    </SettingsGroup>
  );
}

const obstacleWords = {
  personal: "Fungi opens this Team first for you, so it can't be closed.",
  system: "This Team can't be closed.",
  "open-invoice": "Pay the open invoice before closing this Team.",
  unavailable: "To close this Team, email support@fungi.computer.",
} as const;

/** The host asks for the Team's name; here is what closing means, or what stops it. */
function CloseTeam() {
  const settings = useSettings();
  const closing = useQuery({
    queryKey: teamKeys.closing(),
    queryFn: ({ signal }) => settings.run(teamActions.closing, {}, { signal }),
    // The invoice is paid in another tab: look again when the person is back.
    refetchOnWindowFocus: "always",
  });
  const pay = useQuestion(teamActions.payInvoice, {
    failed: "The invoice couldn't be opened",
  });
  const close = useQuestion(teamActions.close, {
    failed: "The Team wasn't closed",
  });
  const obstacle = closing.data?.obstacle;
  return (
    <SettingsGroup
      title="Close Team"
      note={
        obstacle === "personal" || obstacle === "unavailable"
          ? undefined
          : "Closing stops billing and running work for everyone and can't be undone. Files, conversations and your credit are kept until the Team is deleted."
      }
    >
      <LoadState name="Closing this Team" query={closing} />
      {obstacle === undefined ? null : (
        <DataList density="compact" aria-label="Close Team">
          <SettingsRow
            title={
              obstacle === null ? "Close this Team" : obstacleWords[obstacle]
            }
            end={
              obstacle === null ? (
                <Button
                  size="xs"
                  variant="outline"
                  disabled={close.isPending}
                  onClick={() => {
                    close.mutate({});
                  }}
                >
                  Close Team
                </Button>
              ) : obstacle === "open-invoice" ? (
                <Button
                  size="xs"
                  variant="outline"
                  disabled={pay.isPending}
                  onClick={() => {
                    pay.mutate({});
                  }}
                >
                  Pay invoice
                </Button>
              ) : undefined
            }
          />
        </DataList>
      )}
    </SettingsGroup>
  );
}
