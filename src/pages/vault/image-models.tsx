import { Button } from "@fungi.computer/caps/components/button";
import { SettingsGroup } from "@fungi.computer/tourtois/settings-item";
import { useEffect, useRef } from "react";

/** Shown until an Oyster can make images: Cloudflare Workers AI, set up once. */
export function ImageModels({ focus }: { focus: boolean }) {
  const guide = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (focus) guide.current?.focus();
  }, [focus]);
  return (
    <SettingsGroup
      title="Image models"
      aside={
        <Button asChild variant="outline" size="xs">
          <a
            ref={guide}
            href="https://docs.fungi.computer/guides/run-your-own-oyster/#image-models"
            target="_blank"
            rel="noreferrer"
          >
            Set up Cloudflare Workers AI
          </a>
        </Button>
      }
      note="Flux images use Cloudflare Workers AI. A local trial can upload images, not generate them."
      padded
    >
      <ol className="tourtois-settings-lede list-decimal pl-4">
        <li>Enable Workers AI in your Cloudflare account.</li>
        <li>Deploy this Oyster using the setup guide.</li>
        <li>Open Prints at the deployed Oyster address.</li>
      </ol>
    </SettingsGroup>
  );
}
