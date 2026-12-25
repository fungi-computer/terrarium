/** What the Computers page keeps, by what it read. */
export const computersKeys = {
  prices: () => ["settings", "computers", "prices"] as const,
  machines: (computerId: string) =>
    ["settings", "computers", "machines", computerId] as const,
  programs: (computerId: string) =>
    ["settings", "computers", "programs", computerId] as const,
  programOutput: (computerId: string, name: string) =>
    ["settings", "computers", "program-output", computerId, name] as const,
  commandAccess: (computerId: string) =>
    ["settings", "computers", "command-access", computerId] as const,
};
