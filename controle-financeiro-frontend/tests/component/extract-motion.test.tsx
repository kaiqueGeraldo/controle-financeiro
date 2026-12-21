import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import ExtractScreen from "@/screens/private/extract/extractScreen";
import { ExtractFilters } from "@/components/screens/extract/extractFilters";
import type { Account, Transaction } from "@/types";

const api = vi.hoisted(() => ({ list: vi.fn(), totals: vi.fn(), owner: "owner" }));
vi.mock("@/services/transactionService", () => ({
  transactionService: { getAll: api.list, getSummary: api.totals },
}));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { id: api.owner }, isLoading: false }) }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({ error: vi.fn() }) }));
vi.mock("@/hooks/useSidebar", () => ({ useSidebar: () => ({ scrolled: false }) }));
vi.mock("@/contexts/modals/transactionModalContext", () => ({ useTransactionModals: () => ({}) }));
vi.mock("@/hooks/useFinanceData", () => ({
  useFinanceData: () => ({ accounts: [account], categories: [], isLoading: false }),
}));

const account: Account = {
  id: "a", name: "Conta " + "X".repeat(83), type: "CHECKING", balance: 0, color: "#111", isArchived: false,
};
const row: Transaction = {
  id: "tx", accountId: "a", type: "EXPENSE", description: "Despesa", isPaid: true,
  date: "2026-12-10", createdAt: "2026-12-10T12:00:00Z", amount: 14,
};
const page = (item: Transaction) => ({ data: { content: [item], page: { number: 0, totalPages: 1 } } });
const totals = (balance: number) => ({ data: { entries: balance + 14, exits: 14, balance } });

test("mantém filtro e linha montados, oculta resultados antigos e ignora a resposta atrasada", async () => {
  let resolveSlow!: (value: ReturnType<typeof page>) => void;
  let resolveCurrent!: (value: ReturnType<typeof page>) => void;
  api.list.mockResolvedValueOnce(page(row))
    .mockReturnValueOnce(new Promise(resolve => { resolveSlow = resolve; }))
    .mockReturnValueOnce(new Promise(resolve => { resolveCurrent = resolve; }))
    .mockReturnValueOnce(new Promise(() => {}));
  api.totals.mockResolvedValueOnce(totals(26)).mockResolvedValueOnce(totals(52)).mockResolvedValue(totals(-14));

  const view = render(<ExtractScreen />);
  const name = await screen.findByText(account.name);
  expect(name.className).toContain("[overflow-wrap:anywhere]");
  expect(name.className).not.toMatch(/truncate|max-w-20/);
  const all = screen.getByRole("button", { name: "Tudo" });
  const indicator = all.parentElement!.querySelector("span")!;
  expect(indicator.className).toContain("motion-safe:transition-");
  expect(screen.getByText("R$ 26,00")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Entradas" }));
  expect(indicator.style.transform).toBe("translateX(100%)");
  expect(screen.queryByText("R$ 26,00")).toBeNull();
  expect(name.closest("[hidden]")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Ver detalhes de Despesa" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Saídas" }));
  expect(api.list).toHaveBeenCalledTimes(3);
  expect(api.list.mock.calls[1][0].signal.aborted).toBe(true);
  expect(indicator.style.transform).toBe("translateX(200%)");
  await act(async () => resolveCurrent(page(row)));
  expect(screen.getByText(account.name)).toBe(name);
  expect(name.closest("[hidden]")).toBeNull();
  await act(async () => resolveSlow(page({ ...row, description: "Antiga", type: "INCOME" })));
  expect(screen.queryByText("Antiga")).toBeNull();
  expect(screen.queryByText("R$ 52,00")).toBeNull();
  expect(screen.getByRole("button", { name: "Tudo" })).toBe(all);
  api.owner = "another";
  view.rerender(<ExtractScreen />);
  expect(name.isConnected).toBe(false);
});

test("exibe o nome inteiro no filtro e transmite Transferências sem aguardar a transição", () => {
  const change = vi.fn();
  render(<ExtractFilters accounts={[account]} filterAccountId="a" filterType="todos"
    setFilterAccountId={vi.fn()} setFilterType={change} />);
  expect(screen.getByText(account.name).className).not.toContain("truncate");
  fireEvent.click(screen.getByRole("button", { name: "Transferências" }));
  expect(change).toHaveBeenCalledWith("TRANSFER");
});

vi.mock("@/contexts/browserTodayContext", () => ({ useProductToday: () => "2026-12-10" }));

test("A receber destaca vencimentos, mostra só o saldo parcial e restaura o extrato ao sair", async () => {
  api.list.mockReset().mockResolvedValueOnce(page(row)).mockResolvedValueOnce({ data: {
    content: [
      { ...row, type: "INCOME", description: "Parcial", status: "PARTIALLY_SETTLED", isPaid: false, dueDate: "2026-12-09", remainingAmount: 4 },
      { ...row, id: "p2", type: "INCOME", description: "Pendente", status: "PENDING", isPaid: false },
    ], page: { number: 0, totalPages: 2 },
  } });
  api.totals.mockReset().mockResolvedValue(totals(26));
  render(<ExtractScreen />);
  await act(async () => {});
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "A receber" })); });
  expect(screen.getByRole('button', { name: 'Carregar mais receitas' })).toBeTruthy();
  expect(screen.getByText("Vencido")).toBeTruthy();
  expect(screen.getByText("Vence hoje")).toBeTruthy();
  expect(screen.getByText("Em aberto: R$ 4,00")).toBeTruthy();
  expect(screen.queryByText("Exportar período")).toBeNull();
  expect(screen.queryByText("R$ 26,00")).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Tudo" })); });
  expect(screen.getByText("Exportar período")).toBeTruthy();
  expect(screen.getByText("R$ 26,00")).toBeTruthy();
  expect(screen.queryByText("Vencido")).toBeNull();
});
