/** What the Team page keeps, by what it read. */
export const teamKeys = {
  details: () => ["settings", "team", "details"] as const,
  address: (handle: string) => ["settings", "team", "address", handle] as const,
  members: () => ["settings", "team", "members"] as const,
  invitations: () => ["settings", "team", "invitations"] as const,
  closing: () => ["settings", "team", "closing"] as const,
  history: (part: "team" | "channels" | "admin") =>
    ["settings", "team", "history", part] as const,
  agentsWithoutMaker: () =>
    ["settings", "team", "agents-without-maker"] as const,
  archivedAgents: () => ["settings", "team", "archived-agents"] as const,
};
