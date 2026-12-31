import type { SettingsChannel } from "@fungi.computer/agar/settings/channels";

/** Host-reported refusal, not inferred from directory names or binding ids. */
export function ChannelAvailability({
  binding,
}: Readonly<{ binding: SettingsChannel["binding"] }>) {
  return binding.unavailableReason === undefined ? null : (
    <span role="status" className="block text-warning">
      This channel cannot answer because its Agent is not hosted by this Team.
    </span>
  );
}
