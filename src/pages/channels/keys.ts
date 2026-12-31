/** Query keys the Channels page's parts share. */
export const listKey = ["settings", "channels", "list"] as const;
export const agentsKey = ["settings", "channels", "agents"] as const;
export const discordKey = ["settings", "channels", "discord"] as const;
export const creationAgentsKey = [...agentsKey, "hosted"] as const;
