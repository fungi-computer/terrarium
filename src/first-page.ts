import type { SettingsLocation } from "@fungi.computer/tourtois/settings-routes";

export const firstPage: SettingsLocation = {
  category: "apps",
  appKey: null,
  section: "permissions",
};

/** The page a link asked for, or the first one when this person has no such page. */
export const offeredPage = (
  asked: SettingsLocation,
  offered: readonly SettingsLocation["category"][],
): SettingsLocation => (offered.includes(asked.category) ? asked : firstPage);
