import { failureMessage } from "@fungi.computer/agar/errors";
import {
  sitesActions,
  type SettingsSite,
  type SettingsSiteDomain,
  type SettingsSiteDomains,
} from "@fungi.computer/agar/settings/sites";
import { Button } from "@fungi.computer/caps/components/button";
import { CopyField } from "@fungi.computer/caps/components/copy-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@fungi.computer/caps/components/dialog";
import { Input } from "@fungi.computer/caps/components/input";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useSettings } from "../../settings.js";
import { notice } from "../shared/notice.js";
import { newRequestId } from "../shared/request-id.js";
import { useQuestion } from "../shared/use-question.js";

const statuses = {
  waiting_for_dns: "Waiting for your DNS",
  making_certificate: "Making the certificate",
  live: "Live",
  unpaid: "Stopped",
  removing: "Being removed",
} satisfies Record<SettingsSiteDomain["status"], string>;

/** Why somebody would open a domain; null while it simply works. */
export const domainState = ({ status, problem }: SettingsSiteDomain) =>
  status !== "live"
    ? statuses[status]
    : problem === null
      ? null
      : "Needs attention";

/** A domain in one line of its Site's row: its name, and what it waits for. */
export const domainInBrief = (domain: SettingsSiteDomain) => {
  const state = domainState(domain);
  return state === null
    ? domain.hostname
    : `${domain.hostname} (${state.toLowerCase().replace("dns", "DNS")})`;
};

const domainsKey = (scope: string) =>
  ["settings", "sites", scope, "domains"] as const;

/** Every Site's own domains, read again by itself while one is on its way. */
export function useSiteDomains() {
  const settings = useSettings();
  return useQuery({
    queryKey: domainsKey(settings.identity.scope),
    queryFn: ({ signal }) => settings.run(sitesActions.domains, {}, { signal }),
    enabled: settings.offers(sitesActions.domains),
    staleTime: 0,
    refetchInterval: ({ state }) =>
      state.data?.domains.some(
        ({ status }) => status !== "live" && status !== "unpaid",
      )
        ? 20_000
        : false,
  });
}

const day = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { dateStyle: "medium" });

/** The two records, to copy to wherever the domain's DNS is. */
function Records({ domain }: Readonly<{ domain: SettingsSiteDomain }>) {
  return (
    <div className="grid gap-md">
      <p>
        Add these records where the domain&apos;s DNS is. We look every few
        minutes; DNS can take up to a day.
      </p>
      {domain.records.map(({ type, name, value }) => (
        <div
          key={type}
          role="group"
          aria-label={`${type} record`}
          className="grid gap-sm"
        >
          <CopyField fieldLabel={`${type} name`} value={name} />
          <CopyField fieldLabel={`${type} value`} value={value} />
        </div>
      ))}
      <p>Leave the TXT record there: it shows that the domain is yours.</p>
      {domain.bare ? (
        <p>
          If your DNS provider refuses a CNAME for {domain.hostname}, remove
          this domain, add www.{domain.hostname} and forward the bare name to
          it.
        </p>
      ) : null}
    </div>
  );
}

function DomainEntry({
  domain,
  busy,
  onCheck,
  onRenew,
  onRemove,
}: Readonly<{
  domain: SettingsSiteDomain;
  busy: boolean;
  onCheck: (() => void) | undefined;
  onRenew: (() => void) | undefined;
  onRemove: (() => void) | undefined;
}>) {
  const { hostname, status, problem, keptByAnother, endsAt } = domain;
  const waiting =
    status === "waiting_for_dns" || status === "making_certificate";
  return (
    <section className="grid gap-md text-sm" aria-label={hostname}>
      <p>
        <strong>{hostname}</strong> ·{" "}
        <span role="status">{statuses[status]}</span>
      </p>
      {problem === null ? null : <p>{problem}</p>}
      {endsAt === null ? null : (
        <p>
          {keptByAnother
            ? `If nothing changes, it is removed on ${day(endsAt)}.`
            : status === "live"
              ? `It stops on ${day(endsAt)} unless this is solved.`
              : `It is let go on ${day(endsAt)} unless it works by then.`}
        </p>
      )}
      {!keptByAnother && (waiting || (status === "live" && endsAt !== null)) ? (
        <Records domain={domain} />
      ) : null}
      {!keptByAnother && status === "live" && hostname.startsWith("www.") ? (
        <p>
          To bring people from {hostname.slice(4)} here too, forward it to{" "}
          {hostname} where you bought the domain.
        </p>
      ) : null}
      {status === "removing" ? null : (
        <div className="flex justify-end gap-sm">
          {onRemove === undefined ? null : (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              aria-label={`Remove ${hostname}`}
              onClick={onRemove}
            >
              Remove
            </Button>
          )}
          {status === "unpaid" ? (
            onRenew === undefined ? null : (
              <Button size="sm" disabled={busy} onClick={onRenew}>
                Turn it on again
              </Button>
            )
          ) : onCheck === undefined ? null : (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={onCheck}
            >
              Check now
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function AddForm({
  another,
  busy,
  onAdd,
}: Readonly<{
  another: boolean;
  busy: boolean;
  onAdd: (hostname: string) => void;
}>) {
  const [typed, setTyped] = useState("");
  const hostname = typed.trim();
  return (
    <form
      className="grid gap-sm text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (hostname.length > 0 && !busy) onAdd(hostname);
      }}
    >
      <label className="grid gap-xs">
        <span>{another ? "Another domain" : "A domain you own"}</span>
        <Input
          value={typed}
          placeholder="www.example.com"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="url"
          maxLength={300}
          onChange={(event) => {
            setTyped(event.currentTarget.value);
          }}
        />
      </label>
      <div className="flex justify-end">
        <Button
          type="submit"
          size="sm"
          disabled={busy || hostname.length === 0}
        >
          Continue
        </Button>
      </div>
    </form>
  );
}

function Panel({
  siteId,
  site,
  domains,
}: Readonly<{
  siteId: string;
  site: SettingsSite | undefined;
  domains: SettingsSiteDomains;
}>) {
  const settings = useSettings();
  const cache = useQueryClient();
  const key = domainsKey(settings.identity.scope);
  const reload = () => cache.invalidateQueries({ queryKey: key });
  const [removing, setRemoving] = useState<SettingsSiteDomain | null>(null);
  const change = useMutation({
    mutationFn: ({
      kind,
      claimId,
    }: Readonly<{ kind: "check" | "remove"; claimId: string }>) =>
      settings.run(
        kind === "check" ? sitesActions.checkDomain : sitesActions.removeDomain,
        { claimId },
        { requestId: newRequestId() },
      ),
    onSuccess: (now) => {
      cache.setQueryData(key, now);
    },
    onError: async (cause, { kind }) => {
      notice.failed(
        kind === "check"
          ? "The domain couldn't be checked"
          : "The domain wasn't removed",
        cause,
      );
      await reload();
    },
    onSettled: () => {
      setRemoving(null);
    },
  });
  const add = useQuestion(sitesActions.addDomain, {
    failed: "The domain wasn't added",
    onClosed: reload,
  });
  const renew = useQuestion(sitesActions.renewDomain, {
    failed: "The domain wasn't turned on",
    onClosed: reload,
  });
  const busy = change.isPending || add.isPending || renew.isPending;
  const mine = domains.domains.filter((domain) => domain.siteId === siteId);
  if (removing !== null)
    return (
      <>
        <p className="text-sm">
          {site === undefined
            ? `${removing.hostname} is let go, and no further month is paid.`
            : `${removing.hostname} stops opening “${site.name}”, and no further month is paid. The Site stays at ${new URL(site.url).hostname}.`}
        </p>
        <div className="flex justify-end gap-sm">
          <Button
            variant="ghost"
            disabled={change.isPending}
            onClick={() => {
              setRemoving(null);
            }}
          >
            Keep it
          </Button>
          <Button
            variant="destructive"
            loading={change.isPending}
            onClick={() => {
              change.mutate({ kind: "remove", claimId: removing.claimId });
            }}
          >
            Remove domain
          </Button>
        </div>
      </>
    );
  return (
    <>
      {mine.map((domain) => {
        const { claimId, keptByAnother } = domain;
        return (
          <DomainEntry
            key={claimId}
            domain={domain}
            busy={busy}
            // Turned on again only for a public page; one that is live stays paid.
            onCheck={
              !keptByAnother && settings.offers(sitesActions.checkDomain)
                ? () => {
                    change.mutate({ kind: "check", claimId });
                  }
                : undefined
            }
            onRenew={
              !keptByAnother &&
              (site === undefined || site.visibility === "public") &&
              settings.offers(sitesActions.renewDomain)
                ? () => {
                    renew.mutate({ claimId });
                  }
                : undefined
            }
            onRemove={
              settings.offers(sitesActions.removeDomain)
                ? () => {
                    setRemoving(domain);
                  }
                : undefined
            }
          />
        );
      })}
      {site === undefined ||
      domains.monthlyCents === null ||
      !settings.offers(sitesActions.addDomain) ? null : site.visibility ===
        "public" ? (
        <AddForm
          // Empty again once the domain is listed above it.
          key={mine.length}
          another={mine.length > 0}
          busy={busy}
          onAdd={(hostname) => {
            add.mutate({ siteId, hostname });
          }}
        />
      ) : (
        <p className="text-sm">
          Only a public Site can have its own domain. Make it public first.
        </p>
      )}
    </>
  );
}

/**
 * One Site's own domains: add one, follow it until it works, remove it. Without
 * a Site it is one this person can't see, whose domain they may still let go.
 */
export function SiteDomainDialog({
  siteId,
  site,
  read,
  onClose,
}: Readonly<{
  siteId: string;
  site: SettingsSite | undefined;
  read: UseQueryResult<SettingsSiteDomains>;
  onClose: () => void;
}>) {
  const content = useRef<HTMLDivElement>(null);
  const kept = read.data?.domains.some(
    (domain) => domain.siteId === siteId && domain.keptByAnother,
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {/* Its first field holds a record, which nobody came to edit. */}
      <DialogContent ref={content} initialFocus={content}>
        <DialogTitle>Own domain</DialogTitle>
        <DialogDescription>
          {site === undefined
            ? kept
              ? "This domain belongs to a page that only one member can see."
              : "The Site of this domain isn't in your list of Sites."
            : `Open “${site.name}” at an address of your own, such as www.example.com.`}
        </DialogDescription>
        {read.data === undefined ? (
          read.isError ? (
            <div role="alert" className="tourtois-settings-notice">
              <p>{failureMessage("Domains could not load", read.error)}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void read.refetch();
                }}
              >
                Retry
              </Button>
            </div>
          ) : (
            <p role="status">Loading domains…</p>
          )
        ) : (
          <Panel siteId={siteId} site={site} domains={read.data} />
        )}
      </DialogContent>
    </Dialog>
  );
}
