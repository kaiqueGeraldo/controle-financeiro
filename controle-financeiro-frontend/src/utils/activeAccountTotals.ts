import type { AccountPosition } from "@/types";
import { monetaryAggregate } from "@/utils/monetaryAggregate";

// The API range flag also covers archived balances. Validate each active subtotal independently.
export function activeAccountTotals(position: AccountPosition | null, invested: number | null) {
  if (!position?.accounts) return { balance: null, checking: null, total: null };

  const balances: number[] = [];
  const checkingBalances: number[] = [];
  for (const account of position.accounts) {
    if (account.isArchived) continue;
    balances.push(account.balance);
    if (account.type === "CHECKING" || account.type === "CASH") checkingBalances.push(account.balance);
  }
  const balance = monetaryAggregate(balances);
  return {
    balance,
    checking: monetaryAggregate(checkingBalances),
    total: balance === null || invested === null ? null : monetaryAggregate([balance, invested]),
  };
}
