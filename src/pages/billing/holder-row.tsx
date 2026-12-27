import { billingActions } from "@fungi.computer/agar/settings/billing";
import { Button } from "@fungi.computer/caps/components/button";
import { DataList } from "@fungi.computer/caps/components/data-list";
import { Status } from "@fungi.computer/caps/components/status";
import { toast } from "@fungi.computer/caps/components/toaster";
import { WORKBENCH_NOTICES } from "@fungi.computer/tourtois/website-channels";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useSettings } from "../../settings.js";
import { failed } from "../shared/notice.js";
import { BillingRow } from "./billing-card.js";
import { billingKey } from "./queries.js";
import { useBillingQuestion } from "./use-billing-question.js";

/**
 * The person's token holding, in the host's words. A host that doesn't offer
 * it, or has nothing to say, gets no row.
 */
export function HolderRow() {
  const settings = useSettings();
  const status = useQuery({
    queryKey: billingKey("holder-status"),
    queryFn: ({ signal }) =>
      settings.run(billingActions.holderStatus, {}, { signal }),
    enabled: settings.offers(billingActions.holderStatus),
  });
  const link = useBillingQuestion(
    billingActions.linkWallet,
    "The wallet window couldn't be opened",
    "Wallet linked",
  );
  const failure = status.error;
  useEffect(() => {
    if (failure === null) return;
    console.error("Token holding read failed", failure);
    toast.error(failed("Token holding didn't load", failure), {
      id: "holder-status",
      toasterId: WORKBENCH_NOTICES,
      closeButton: true,
    });
  }, [failure]);
  const holding = status.data;
  if (!holding) return null;
  return (
    <>
      <DataList density="compact" aria-label="Token holding">
        <BillingRow data-testid="billing-holder" label="Token holding">
          {!holding.linked ? (
            settings.offers(billingActions.linkWallet) ? (
              <Button
                size="xs"
                loading={link.isPending}
                onClick={() => {
                  link.mutate({});
                }}
              >
                Link a wallet
              </Button>
            ) : null
          ) : (
            "Linked"
          )}
        </BillingRow>
      </DataList>
      {holding.linked ? (
        <Status
          className="billing-holder-status"
          data-testid="billing-holder-status"
          tone={holding.tone}
          label={holding.text}
        />
      ) : (
        <p>{holding.text}</p>
      )}
    </>
  );
}
