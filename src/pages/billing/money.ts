import { formatMoney } from "@fungi.computer/caps/lib/format-money";

/** Dollars arrive as plain decimals; sums are exact, in hundred-thousandths. */
const perDollar = 100_000n;

/** An amount as a whole number of hundred-thousandths of a dollar. */
export function units(usd: string): bigint {
  const [whole = "0", fraction = ""] = usd.split(".");
  return BigInt(whole) * perDollar + BigInt(fraction.padEnd(5, "0"));
}

/** The plain decimal of an amount, with at least its cents. */
export function usdOf(amount: bigint): string {
  const fraction = String(amount % perDollar)
    .padStart(5, "0")
    .replace(/0{1,3}$/u, "");
  return `${String(amount / perDollar)}.${fraction}`;
}

/** Every digit an amount has. */
export const exactMoney = (usd: string): string =>
  formatMoney(Number(usd), { precision: "exact" });

/** An amount in cents, as the page's other figures. */
export const centsMoney = (usd: string): string => formatMoney(Number(usd));

type Reversal = Readonly<{
  heldUsd: string;
  returnsUsd: string;
  owedUsd: string;
}>;

/** What of a payment on hold was already spent. */
export const spentOfHeld = ({
  heldUsd,
  returnsUsd,
}: Pick<Reversal, "heldUsd" | "returnsUsd">): bigint =>
  units(heldUsd) - units(returnsUsd);

/** What new credit pays first, in whole cents, rounded up, as a card pays it. */
function coveredFirst(reversal: Reversal): bigint {
  const cent = perDollar / 100n;
  const missing = units(reversal.owedUsd) + spentOfHeld(reversal);
  return ((missing + cent - 1n) / cent) * cent;
}

const topUpPattern = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/u;

/**
 * The amount somebody typed for a top-up, or null when it isn't one. A comma
 * is a decimal comma (the only mark some phone keypads have); thousands
 * separators are refused rather than guessed.
 */
export function topUpAmount(typed: string): string | null {
  const amount = typed.trim().replace(",", ".");
  return topUpPattern.test(amount) ? amount : null;
}

/** What the top-up field starts with: the smallest amount that leaves credit. */
export const startingTopUp = (
  reversal: Reversal | null,
  minimumUsd: string,
): string =>
  (reversal && topUpAfterReversal(reversal, "", minimumUsd)?.suggested) ??
  usdOf(units(minimumUsd));

/**
 * A top-up while credit was taken back: what to suggest, and what the typed
 * amount does. Null when all of a top-up can be used.
 */
export function topUpAfterReversal(
  reversal: Reversal,
  typed: string,
  minimumUsd: string,
): { suggested: string; split: string | null } | null {
  const debt = coveredFirst(reversal);
  if (debt === 0n) return null;
  const what = spentOfHeld(reversal) === 0n ? "is owed" : "was already spent";
  const suggested = usdOf(debt + units(minimumUsd));
  const amountUsd = typed.trim() === "" ? suggested : topUpAmount(typed);
  if (amountUsd === null || units(amountUsd) < units(minimumUsd))
    return { suggested, split: null };
  const left = units(amountUsd) - debt;
  const credit = left === 0n ? "nothing" : `$${usdOf(left)}`;
  return {
    suggested,
    split:
      left < 0n
        ? `$${usdOf(units(amountUsd))} pays part of the $${usdOf(debt)} that ${what}. None of it becomes credit.`
        : `$${usdOf(debt)} pays what ${what}, ${credit} becomes credit.`,
  };
}
