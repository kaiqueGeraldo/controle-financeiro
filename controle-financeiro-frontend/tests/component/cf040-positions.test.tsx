import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { GoalsProvider } from "@/contexts/goalsContext";
import GoalsScreen from "@/screens/private/goals/goalsScreen";
import type { Goal, Investment } from "@/types";
import { GoalsCard } from "@/components/screens/dashboard/goalsCard";
import { GoalItem } from "@/components/screens/goals/goalItem";
import { GoalDetails } from "@/components/screens/goals/goalDetails";
import { OperationModal } from "@/components/forms/operationModal";
import InvestmentsScreen from "@/screens/private/investments/investmentsScreen";
import { InvestmentsProvider } from "@/contexts/investmentsContext";
import { investmentService } from "@/services/investmentService";
import { goalService } from "@/services/goalService";

vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { id: "owner" }, isLoading: false }) }));
vi.mock("@/hooks/useSidebar", () => ({ useSidebar: () => ({}) }));
vi.mock("@/hooks/useFinanceData", () => ({ useFinanceData: () => ({ accounts: [] }) }));
vi.mock("@/contexts/browserTodayContext", () => ({ useBrowserToday: () => "2026-12-13" }));
vi.mock("@/contexts/habitsContext", () => ({ useHabitsContext: () => ({ habits: [] }) }));
vi.mock("@/contexts/modals/goalModalContext", () => ({ useGoalModals: () => ({}) }));
vi.mock("@/contexts/modals/investmentModalContext", () => ({ useInvestmentModals: () => ({}) }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({ error: vi.fn() }) }));

const asset: Investment = {
  id: "asset-a", ticker: null, name: "Posição", type: "FIXED_INCOME",
  quantity: 3, averagePrice: 0.12345678, currentPrice: 0.10333333,
  valuationAmount: 0.31, totalCost: 0.30, valuationBasis: "TOTAL",
  valuationSource: "USER_PROVIDED", valuationDate: "2026-12-13",
};
const goal: Goal = {
  id: "goal-a", title: "Lista", currentValue: 0.11, targetValue: 2,
  deadline: "2027-01-01", type: "MONETARY", useChecklist: true,
  items: [{ id: "item", name: "Item", estimatedPrice: 2, orderIndex: 1,
    status: "PURCHASED", usedGoalBalance: false }],
};

beforeEach(() => {
  vi.spyOn(investmentService, "corrections").mockResolvedValue({ status: 200, data: [] });
  vi.spyOn(investmentService, "getHistory").mockResolvedValue({ status: 200, data: [] });
  vi.spyOn(goalService, "getAllocations").mockResolvedValue([]);
});

const portfolio = () => render(<InvestmentsProvider><InvestmentsScreen /></InvestmentsProvider>);

test("homônimos sem ticker mantêm ID, centavos e avaliação manual após nova leitura", async () => {
  const other = { ...asset, id: "asset-b", valuationAmount: 0.32 };
  const get = vi.spyOn(investmentService, "getAll")
    .mockResolvedValueOnce({ status: 200, data: [asset, other] })
    .mockResolvedValueOnce({ status: 200, data: [other, asset] });
  for (const index of [1, 0]) {
    const view = portfolio();
    const cards = await screen.findAllByRole("button", { name: /detalhes do investimento Posição/ });
    expect(screen.getByText(/R\$\s*0,63/)).toBeTruthy();
    expect(within(cards[index]).getByText(/R\$\s*0,32/)).toBeTruthy();
    fireEvent.click(cards[index]);
    const detail = within(await screen.findByRole("dialog"));
    await waitFor(() => expect(investmentService.getHistory).toHaveBeenLastCalledWith(other.id, expect.any(AbortSignal)));
    expect(detail.getByText(/R\$\s*0,32/)).toBeTruthy();
    expect(detail.getByText(/13\/12\/2026.*manual/i)).toBeTruthy();
    expect(screen.getByText(/Variação não realizada/i)).toBeTruthy();
    expect(screen.getByText(/\+5\.00%/)).toBeTruthy();
    view.unmount();
  }
  expect(get).toHaveBeenCalledTimes(2);
});

test("avaliação parcial não atribui toda a carteira ao único ativo avaliado", async () => {
  vi.spyOn(investmentService, "getAll").mockResolvedValue({ status: 200,
    data: [asset, { ...asset, id: "asset-c", valuationAmount: null }] });
  portfolio();
  await screen.findByText(/Subtotal conhecido/);
  expect(screen.queryByText("100%")).toBeNull();
  expect(screen.getByText("Avaliação indisponível")).toBeTruthy();
});

test("sem avaliação não exibe subtotal zero nem perda", async () => {
  vi.spyOn(investmentService, "getAll").mockResolvedValue({ status: 200, data: [{ ...asset, valuationAmount: null }] });
  portfolio();
  await screen.findByText("Avaliação indisponível");
  expect(screen.queryByText(/R\$\s*0,00/)).toBeNull();
  expect(screen.queryByText(/Subtotal conhecido/)).toBeNull();
});

test("avaliação manual envia total e data pelo ID, sem operação de caixa", async () => {
  const update = vi.spyOn(investmentService, "updateBalance").mockResolvedValue({ status: 200, data: {} });
  const operation = vi.spyOn(investmentService, "operation").mockRejectedValue(new Error("operação inesperada"));
  render(<OperationModal isOpen asset={asset} onClose={vi.fn()} onSuccess={vi.fn()} />);
  for (const [label, value] of [["Valor informado", "1.01"], ["Data da avaliação", "2026-12-13"], ["Motivo da avaliação", "Revisão"]]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByText("Confirmar Operação"));
  await waitFor(() => expect(update).toHaveBeenCalledWith({
    investmentId: "asset-a", newBalance: 1.01, date: "2026-12-13", reason: "Revisão", source: "USER_PROVIDED",
  }));
  expect(operation).not.toHaveBeenCalled();
});

const showGoal = (selected: Goal) => render(<InvestmentsProvider><GoalsProvider active={false}>
  <GoalItem goal={selected} onClick={vi.fn()} />
  <GoalsCard goals={[selected]} onNewGoal={vi.fn()} />
  <GoalDetails isOpen goal={selected} accounts={[]} cards={[]} history={[]} isHistoryLoading={false}
    onClose={vi.fn()} onDelete={vi.fn()} onDeposit={vi.fn()} />
</GoalsProvider></InvestmentsProvider>);

test("compra completa não inventa reserva ausente nem usa saldo sem conciliação", () => {
  vi.spyOn(investmentService, "getAll").mockResolvedValue({ status: 200, data: [] });
  for (const values of [{ currentValue: null }, { allocationReconciled: false }]) {
    const view = showGoal({ ...goal, ...values } as Goal);
    expect(screen.getAllByText("1 de 1 item comprado")).toHaveLength(3);
    expect(screen.getAllByText(/Reservado: indisponível/)).toHaveLength(3);
    view.unmount();
  }
});

test("orçamento automático não é gravado ao renomear checklist vazio", async () => {
  vi.spyOn(investmentService, "getAll").mockResolvedValue({ status: 200, data: [] });
  const update = vi.spyOn(goalService, "update").mockResolvedValue({ status: 200, data: goal });
  showGoal({ ...goal, items: [], targetValue: 0 });
  fireEvent.click(screen.getByLabelText("Editar meta"));
  fireEvent.change(screen.getByDisplayValue("Lista"), { target: { value: "Outra" } });
  fireEvent.click(screen.getByText("Salvar"));
  await waitFor(() => expect(update).toHaveBeenCalledWith("goal-a", { title: "Outra", deadline: "2027-01-01" }));
});

vi.mock("@/hooks/useCards", () => ({ useCards: () => ({ cards: [] }) }));

test("metas homônimas após nova leitura preservam compra, reserva parcial e preço desconhecido", async () => {
  vi.spyOn(investmentService, "getAll").mockResolvedValue({ status: 200, data: [] });
  vi.spyOn(goalService, "getPurchases").mockResolvedValue([]);
  vi.spyOn(goalService, "getHistory").mockResolvedValue({ status: 200, data: [] });
  const other = { ...goal, id: "goal-b", currentValue: 0.22, items: [] };
  const get = vi.spyOn(goalService, "getAll")
    .mockResolvedValueOnce({ status: 200, data: [goal, other] })
    .mockResolvedValueOnce({ status: 200, data: [other, goal] });
  for (const index of [0, 1]) {
    const view = render(<InvestmentsProvider><GoalsProvider><GoalsScreen /></GoalsProvider></InvestmentsProvider>);
    const cards = await screen.findAllByRole("button", { name: "Ver detalhes da meta Lista" });
    expect(screen.getByText(/R\$\s*0,33/)).toBeTruthy();
    expect(within(cards[index]).getByText(/Reservado: R\$\s*0,11/)).toBeTruthy();
    fireEvent.click(cards[index]);
    const detail = within(await screen.findByRole("dialog"));
    expect(goalService.getAllocations).toHaveBeenLastCalledWith(goal.id, expect.any(AbortSignal));
    expect(detail.getByText(/Reservado: R\$\s*0,11/)).toBeTruthy();
    expect(detail.getByText("1 de 1 item comprado")).toBeTruthy();
    expect(detail.getByText("Preço pago indisponível")).toBeTruthy();
    view.unmount();
  }
  expect(get).toHaveBeenCalledTimes(2);
});

test("preço unitário mantém oito casas e custo ausente não vira zero", async () => {
  const incomplete = { ...asset, type: "STOCK", averagePrice: null, totalCost: null } as unknown as Investment;
  vi.spyOn(investmentService, "getAll").mockResolvedValue({ status: 200, data: [incomplete] });
  portfolio();
  fireEvent.click(await screen.findByRole("button", { name: /detalhes do investimento Posição/ }));
  const detail = within(await screen.findByRole("dialog"));
  expect(detail.queryByText(/R\$\s*0,00/)).toBeNull();
  expect(detail.getByText(/R\$\s*0,10333333/)).toBeTruthy();
  expect(screen.getByText("Custo ou avaliação indisponível")).toBeTruthy();
});
