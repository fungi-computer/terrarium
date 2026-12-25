import { avatarActions } from "@fungi.computer/agar/settings/avatar";
import {
  defaultMemberAvatar,
  memberAvatarSchema,
  type MemberAvatar,
} from "@fungi.computer/sprite-zdog/avatar";
import { SettingsPageHead } from "@fungi.computer/tourtois/settings-item";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSettings } from "../../settings.js";
import { LoadState } from "../shared/load-state.js";
import { notice } from "../shared/notice.js";
import { AvatarPicker } from "./avatar-picker.js";

const queryKey = ["settings", "avatar", "look"];

/** The person's own character; every choice is saved as it is made. */
export function AvatarPage() {
  const settings = useSettings();
  const cache = useQueryClient();
  const saved = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const { look } = await settings.run(avatarActions.read, {}, { signal });
      return look === null
        ? defaultMemberAvatar
        : memberAvatarSchema.parse(look);
    },
  });
  const save = useMutation({
    mutationFn: async (look: MemberAvatar) =>
      memberAvatarSchema.parse(
        (await settings.run(avatarActions.save, { look })).look,
      ),
    onMutate: async (look) => {
      await cache.cancelQueries({ queryKey });
      const before = cache.getQueryData<MemberAvatar>(queryKey);
      cache.setQueryData(queryKey, look);
      return before;
    },
    onSuccess: (look) => {
      cache.setQueryData(queryKey, look);
    },
    onError: (cause, _look, before) => {
      cache.setQueryData(queryKey, before);
      notice.failed("Your avatar wasn't saved", cause);
    },
  });
  return (
    <section
      className="tourtois-avatar-settings"
      aria-labelledby="tourtois-avatar-heading"
    >
      <SettingsPageHead
        title="Avatar"
        titleId="tourtois-avatar-heading"
        intro="Choose your character, colors and drawing style. Changes save automatically."
      />
      {saved.data === undefined ? (
        <LoadState name="Your avatar" query={saved} />
      ) : (
        <AvatarPicker
          value={saved.data}
          disabled={save.isPending}
          onChange={(look) => {
            save.mutate(look);
          }}
        />
      )}
    </section>
  );
}
