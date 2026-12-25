/** Everything Billing reads lives under one key, so one press can refresh it. */
export const billingKey = (...parts: readonly string[]) =>
  ["settings", "billing", ...parts] as const;
