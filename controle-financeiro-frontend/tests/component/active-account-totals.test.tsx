import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { Account, AccountPosition } from "@/types";
import { activeAccountTotals } from "@/utils/activeAccountTotals";
import AccountsScreen from "@/screens/private/accounts/accountsScreen";

function account(id: string, type: Account["type"], balance: number, isArchived = false): Account {
  return { id, name: id, type, balance, color: "#123456", isArchived };
}

const position: AccountPosition = {
  asOfDate: "2026-12-15", totalBalance: "1225.10", checkingBalance: "1220.10", archivedBalance: "1200.00",
  outsideSupportedRange: false,
  accounts: [
    account("Banco", "CHECKING", 20.20),
    account("Carteira", "CASH", -0.10),
    account("Reserva", "SAVINGS", 5),
    account("Antiga", "CHECKING", 1200, true),
  ],
};

const session = vi.hoisted(() => ({ privacyMode: false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: session }) }));
vi.mock("@/hooks/useDashboard", () => ({ useDashboard: () => ({}) }));
vi.mock("@/hooks/useInvestments", () => ({ useInvestments: () => ({ totalInvestido: 2.20, valuationComplete: false }) }));
vi.mock("@/contexts/modals/accountModalContext", () => ({ useAccountModals: () => ({}) }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({}) }));
vi.mock("@/hooks/useFinanceData", () => ({ useFinanceData: () => ({
  accounts: [], accountPosition: position, saldoTotal: 1225.10,
}) }));

test("totais ativos isolam centavos, saldos negativos e a faixa dos arquivados", () => {
  expect(activeAccountTotals(position, 2.20)).toEqual({ checking: 20.10, balance: 25.10, total: 27.30 });
  const max = 999999999999.99;
  const accounts = [account("A", "CHECKING", max), account("B", "CHECKING", 0.01),
    account("C", "CHECKING", -max), account("D", "CASH", max, true), account("E", "CASH", max, true)];
  const large = { ...position, accounts, outsideSupportedRange: true };
  expect(activeAccountTotals(large, 0.02)).toEqual({ checking: 0.01, balance: 0.01, total: 0.03 });
  expect(activeAccountTotals({ ...large, accounts: accounts.slice(0, 2) }, 1)).toEqual({ checking: null, balance: null, total: null });
  expect(activeAccountTotals(large, max).total).toBeNull();
});

test("posição ausente difere de zero e investimentos indisponíveis não apagam o caixa", () => {
  expect(activeAccountTotals(null, 0)).toEqual({ checking: null, balance: null, total: null });
  expect(activeAccountTotals({ ...position, accounts: position.accounts.slice(-1) }, 0)).toEqual({ checking: 0, balance: 0, total: 0 });
  expect(activeAccountTotals(position, null)).toEqual({ checking: 20.10, balance: 25.10, total: null });
});

test("resumo ativo, ajuda por teclado e privacidade sem novas buscas", async () => {
  const user = userEvent.setup();
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const { rerender } = render(<AccountsScreen />);
  expect(screen.getByText("Ativos avaliados")).toBeTruthy();
  expect(screen.getByText(/27,30/)).toBeTruthy();
  expect(screen.getByText(/20,10/)).toBeTruthy();
  expect(screen.queryByText(/1\.200,00/)).toBeNull();
  const help = screen.getByRole("button", { name: "Sobre as contas arquivadas" });
  help.focus();
  await user.keyboard("{Enter}");
  expect(help.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("region", { name: "Posição de contas arquivadas" }).textContent).toContain("Antiga");
  expect(screen.getAllByText(/1\.200,00/)).toHaveLength(2);
  session.privacyMode = true;
  rerender(<AccountsScreen />);
  for (const amount of screen.getAllByText(/1\.200,00|27,30|20,10|2,20/)) {
    expect(amount.closest('[aria-hidden="true"]')).toBeTruthy();
  }
  await user.keyboard("{Escape}");
  expect(help.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(help);
  expect(fetcher).not.toHaveBeenCalled();
});
