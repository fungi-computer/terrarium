import { Button } from "@fungi.computer/caps/components/button";

/** A way to the host's own page, which opens beside the App. */
export function HostLink({
  href,
  label,
  text,
}: {
  href: string;
  label: string;
  text: string;
}) {
  return (
    <Button asChild variant="outline" size="xs">
      <a
        aria-label={label}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
      >
        {text}
      </a>
    </Button>
  );
}
