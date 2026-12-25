import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@fungi.computer/caps/components/dropdown-menu";
import { IconButton } from "@fungi.computer/caps/components/icon-button";
import { MoreHorizontal } from "lucide-react";
import type { ReactNode } from "react";

/** A row's secondary actions behind one ⋯ menu. */
export function RowActions({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <IconButton
            variant="outline"
            size="sm"
            icon={<MoreHorizontal />}
            aria-label={label}
          />
        }
      />
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}
