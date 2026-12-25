import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@fungi.computer/caps/components/button";
import { IconButton } from "@fungi.computer/caps/components/icon-button";
import { MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@fungi.computer/caps/components/dropdown-menu";
import { DataList } from "@fungi.computer/caps/components/data-list";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@fungi.computer/caps/components/dialog";
import { toast } from "@fungi.computer/caps/components/toaster";
import { failureMessage } from "@fungi.computer/agar/errors";
import { WORKBENCH_NOTICES } from "@fungi.computer/tourtois/website-channels";
import { requestIds } from "@fungi.computer/tourtois/team-directory";
import {
  SettingsEmpty,
  SettingsGroup,
  SettingsPageHead,
  SettingsRow,
} from "@fungi.computer/tourtois/settings-item";
import type { Navigate } from "@fungi.computer/tourtois/settings-sections";
import { useSettings } from "../../settings.js";
import {
  sitesActions,
  type SettingsSite,
  type SettingsSiteDomain,
} from "@fungi.computer/agar/settings/sites";

import {
  domainInBrief,
  domainState,
  SiteDomainDialog,
  useSiteDomains,
} from "./site-domain.js";

/** How full the Team's plan is; over the limit is allowed and not an error. */
function Allowance({
  used,
  allowance,
  onBilling,
}: Readonly<{
  used: number;
  allowance: Readonly<{
    limit: number | null;
    refusal: string;
    proGivesMore: boolean;
  }> | null;
  onBilling: (() => void) | undefined;
}>) {
  const limit = allowance?.limit ?? null;
  if (allowance === null || limit === null) return null;
  return (
    <p className="tourtois-settings-lede">
      {`${String(used)} of ${String(limit)} Sites`}
      {used < limit ? null : (
        <>
          {". "}
          {allowance.refusal}
          {!allowance.proGivesMore || onBilling === undefined ? null : (
            <>
              {" "}
              <Button size="xs" variant="outline" onClick={onBilling}>
                Billing
              </Button>
            </>
          )}
        </>
      )}
    </p>
  );
}

/** The host's reason some Sites stopped, with the way to Billing. */
function Stopped({
  reason,
  onBilling,
}: Readonly<{ reason: string; onBilling: (() => void) | undefined }>) {
  return (
    <p className="tourtois-settings-lede">
      {reason}
      {onBilling === undefined ? null : (
        <>
          {" "}
          <Button size="xs" variant="outline" onClick={onBilling}>
            Billing
          </Button>
        </>
      )}
    </p>
  );
}

/** Where people find a Site: at its own domains, or else at ours. */
function SiteAddress({
  site,
  domains,
}: Readonly<{ site: SettingsSite; domains: readonly SettingsSiteDomain[] }>) {
  const shown =
    domains.length > 0
      ? domains.map(domainInBrief).join(" · ")
      : site.visibility === "private" || site.visibility === "member"
        ? null
        : new URL(site.url).hostname;
  return shown === null ? null : (
    <span className="tourtois-site-address" title={shown}>
      {shown}
    </span>
  );
}

type Visibility = SettingsSite["visibility"];
/** What this page can choose; "Only you" is chosen in the Pages App. */
type Choice = Exclude<Visibility, "member">;
type Confirmation = Readonly<{
  site: SettingsSite;
  kind: Exclude<Choice, "private"> | "delete" | "rotate";
}>;

/** Who can open a Site, fewest people first. */
const AUDIENCES = [
  { visibility: "member", label: "Only you", action: null },
  { visibility: "private", label: "Only your Team", action: "Only your Team" },
  { visibility: "unlisted", label: "Unlisted", action: "Make unlisted" },
  { visibility: "public", label: "Public", action: "Make public" },
] as const satisfies readonly Readonly<{
  visibility: Visibility;
  label: string;
  action: string | null;
}>[];
const audienceRank = (visibility: Visibility) =>
  AUDIENCES.findIndex((audience) => audience.visibility === visibility);

/** What each confirmation asks, naming who can open the Site afterwards. */
function confirmationText({ site, kind }: Confirmation) {
  switch (kind) {
    case "delete":
      return {
        title: "Delete Site?",
        description: `Delete “${site.name}”? Its links will stop working and its name cannot be reused.`,
        action: "Delete Site",
      };
    case "rotate":
      return {
        title: "Rotate share link?",
        description: `Replace the share link for “${site.name}”? The old link will stop working.`,
        action: "Rotate link",
      };
    case "unlisted":
      return {
        title: "Let people outside your Team open it?",
        description: `Anyone who has the link will be able to open “${site.name}”, without signing in. Search engines are told to skip it. You can choose “Only your Team” again here.`,
        action: "Make unlisted",
      };
    case "public":
      return {
        title: "Make Site public?",
        description:
          site.visibility !== "unlisted"
            ? `Anyone on the internet will be able to open “${site.name}”, without signing in. You can choose “Only your Team” again here.`
            : `Anyone will be able to open “${site.name}”. Its unlisted link will stop working.`,
        action: "Make public",
      };
  }
}

type Change = Readonly<{
  site: SettingsSite;
  kind: Choice | "delete" | "rotate";
}>;

export function SitesPage({
  onNavigate,
}: Readonly<{
  /** Takes the window to Billing; absent where there is none. */
  onNavigate?: Navigate | undefined;
}>) {
  const settings = useSettings();
  const client = useQueryClient();
  const queryKey = ["settings", "sites", settings.identity.scope] as const;
  const sites = useQuery({
    queryKey,
    queryFn: ({ signal }) => settings.run(sitesActions.list, {}, { signal }),
    staleTime: 0,
  });
  const canManage = settings.offers(sitesActions.setVisibility);
  const canDelete = settings.offers(sitesActions.delete);
  const domains = useSiteDomains();
  const domainsOf = ({ siteId }: SettingsSite) =>
    domains.data?.domains.filter((domain) => domain.siteId === siteId) ?? [];
  const canAddDomain =
    settings.offers(sitesActions.addDomain) &&
    domains.data?.monthlyCents !== null;
  // By id, so the window follows the list when it is read again.
  const [domainOf, setDomainOf] = useState<string | null>(null);
  const domainSite = sites.data?.sites.find(
    ({ siteId }) => siteId === domainOf,
  );
  // A page somebody keeps to themselves is in nobody else's list, but its
  // domain is still paid for: whoever may remove it finds it here.
  const loose =
    sites.data !== undefined && settings.offers(sitesActions.removeDomain)
      ? (domains.data?.domains.filter(
          ({ siteId }) =>
            !sites.data.sites.some((site) => site.siteId === siteId),
        ) ?? [])
      : [];
  const toBilling =
    onNavigate &&
    (() => {
      onNavigate({ category: "billing" });
    });
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const mutation = useMutation({
    mutationFn: async ({ site: { siteId, visibility }, kind }: Change) => {
      const options = { requestId: requestIds.request.generate() };
      if (kind === "delete")
        await settings.run(sitesActions.delete, { siteId }, options);
      else if (kind === "rotate")
        await settings.run(sitesActions.rotateLink, { siteId }, options);
      else
        await settings.run(
          sitesActions.setVisibility,
          { siteId, from: visibility, visibility: kind },
          options,
        );
    },
    // A refusal can mean the list is stale: read it again before another try.
    onSettled: async () => {
      setConfirmation(null);
      await client.invalidateQueries({ queryKey });
    },
    onError: (cause) =>
      toast.error(failureMessage("The Site action failed", cause), {
        toasterId: WORKBENCH_NOTICES,
      }),
  });
  const change = (site: SettingsSite, kind: Change["kind"]) => {
    mutation.mutate({ site, kind });
  };
  // Ask before more people can open a Site; closing it takes effect at once.
  const setAudience = (site: SettingsSite, visibility: Choice) => {
    if (
      visibility !== "private" &&
      audienceRank(visibility) > audienceRank(site.visibility)
    )
      setConfirmation({ site, kind: visibility });
    else change(site, visibility);
  };
  const asked = confirmation === null ? null : confirmationText(confirmation);
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied", { toasterId: WORKBENCH_NOTICES });
    } catch (cause) {
      console.error("Site link copy failed", cause);
      toast.error(
        failureMessage("The browser could not copy the Site link", cause),
        { toasterId: WORKBENCH_NOTICES },
      );
    }
  };
  return (
    <section
      className="tourtois-settings-content tourtois-settings-stack"
      aria-label="Sites"
    >
      <SettingsPageHead
        title="Sites"
        intro="Pages and services your Agents published, and who can open them."
      />
      {sites.data?.stopped ? (
        <Stopped reason={sites.data.stopped.reason} onBilling={toBilling} />
      ) : null}
      {sites.data === undefined ? null : (
        <Allowance
          used={sites.data.used}
          allowance={sites.data.allowance}
          onBilling={toBilling}
        />
      )}
      {sites.isPending ? <p role="status">Loading Sites…</p> : null}
      {sites.isError ? (
        <div role="alert" className="tourtois-settings-notice">
          <p>{failureMessage("Sites could not load", sites.error)}</p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void sites.refetch();
            }}
          >
            Retry
          </Button>
        </div>
      ) : null}
      {sites.data === undefined ? null : (
        <SettingsGroup title="Published">
          <DataList density="compact" aria-label="Published Sites">
            {sites.data.sites.length === 0 ? (
              <SettingsEmpty>
                No Sites yet. Ask an Agent to publish a page or service.
              </SettingsEmpty>
            ) : null}
            {sites.data.sites.map((site) => (
              <SettingsRow
                key={site.siteId}
                title={
                  <a
                    href={
                      site.visibility === "unlisted" ? site.shareUrl : site.url
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Open ${site.name}`}
                  >
                    {site.name}
                  </a>
                }
                detail={<SiteAddress site={site} domains={domainsOf(site)} />}
                end={
                  <>
                    <span className="tourtois-site-visibility">
                      {sites.data.stopped?.siteIds.includes(site.siteId)
                        ? "Stopped"
                        : AUDIENCES[audienceRank(site.visibility)]?.label}
                    </span>
                    <Button
                      size="xs"
                      variant="outline"
                      aria-label={`Copy link for ${site.name}`}
                      onClick={() => {
                        void copy(site.url);
                      }}
                    >
                      Copy
                    </Button>
                    {canManage ||
                    canDelete ||
                    canAddDomain ||
                    domainsOf(site).length > 0 ||
                    site.visibility === "unlisted" ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <IconButton
                              variant="outline"
                              size="sm"
                              icon={<MoreHorizontal />}
                              aria-label={`More actions for ${site.name}`}
                            />
                          }
                        />
                        <DropdownMenuContent align="end">
                          {site.visibility === "unlisted" ? (
                            <>
                              <DropdownMenuItem
                                aria-label={`Copy share link for ${site.name}`}
                                onSelect={() => {
                                  void copy(site.shareUrl);
                                }}
                              >
                                Share
                              </DropdownMenuItem>
                              {canManage ? (
                                <DropdownMenuItem
                                  disabled={mutation.isPending}
                                  aria-label={`Rotate link for ${site.name}`}
                                  onSelect={() => {
                                    setConfirmation({ site, kind: "rotate" });
                                  }}
                                >
                                  Rotate
                                </DropdownMenuItem>
                              ) : null}
                            </>
                          ) : null}
                          {canManage
                            ? AUDIENCES.flatMap((audience) =>
                                audience.action === null ||
                                audience.visibility === site.visibility
                                  ? []
                                  : [audience],
                              ).map(({ visibility, action }) => (
                                <DropdownMenuItem
                                  key={visibility}
                                  disabled={mutation.isPending}
                                  aria-label={`${action}: ${site.name}`}
                                  onSelect={() => {
                                    setAudience(site, visibility);
                                  }}
                                >
                                  {action}
                                </DropdownMenuItem>
                              ))
                            : null}
                          {canAddDomain || domainsOf(site).length > 0 ? (
                            <DropdownMenuItem
                              aria-label={`Own domain for ${site.name}`}
                              onSelect={() => {
                                setDomainOf(site.siteId);
                              }}
                            >
                              {canAddDomain && domainsOf(site).length === 0
                                ? "Use your own domain"
                                : "Own domain"}
                            </DropdownMenuItem>
                          ) : null}
                          {canDelete ? (
                            <DropdownMenuItem
                              variant="destructive"
                              disabled={mutation.isPending}
                              aria-label={`Delete ${site.name}`}
                              onSelect={() => {
                                setConfirmation({ site, kind: "delete" });
                              }}
                            >
                              Delete
                            </DropdownMenuItem>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </>
                }
              />
            ))}
          </DataList>
        </SettingsGroup>
      )}
      {loose.length === 0 ? null : (
        <SettingsGroup title="Other domains">
          <DataList density="compact" aria-label="Other domains">
            {loose.map((domain) => (
              <SettingsRow
                key={domain.claimId}
                title={domain.hostname}
                detail={
                  [
                    domainState(domain),
                    domain.keptByAnother ? "Private to a member" : null,
                  ]
                    .filter((part) => part !== null)
                    .join(" · ") || null
                }
                end={
                  <Button
                    size="xs"
                    variant="outline"
                    aria-label={`Manage ${domain.hostname}`}
                    onClick={() => {
                      setDomainOf(domain.siteId);
                    }}
                  >
                    Manage
                  </Button>
                }
              />
            ))}
          </DataList>
        </SettingsGroup>
      )}
      {domainOf === null ||
      (domainSite === undefined &&
        !loose.some(({ siteId }) => siteId === domainOf)) ? null : (
        <SiteDomainDialog
          siteId={domainOf}
          site={domainSite}
          read={domains}
          onClose={() => {
            setDomainOf(null);
          }}
        />
      )}
      <Dialog
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setConfirmation(null);
        }}
      >
        <DialogContent>
          <DialogTitle>{asked?.title}</DialogTitle>
          <DialogDescription>{asked?.description}</DialogDescription>
          <div className="flex justify-end gap-sm">
            <Button
              variant="ghost"
              disabled={mutation.isPending}
              onClick={() => {
                setConfirmation(null);
              }}
            >
              Cancel
            </Button>
            <Button
              disabled={mutation.isPending}
              onClick={() => {
                if (confirmation) change(confirmation.site, confirmation.kind);
              }}
            >
              {asked?.action}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
