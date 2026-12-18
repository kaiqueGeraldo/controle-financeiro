import { act, renderHook } from "@testing-library/react";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import type { ReactNode } from "react";
import { FinanceProvider, useFinanceContext } from "@/contexts/financeContext";
import { DashboardProvider, useDashboardContext } from "@/contexts/dashboardContext";
import { PlanningProvider, usePlanningContext } from "@/contexts/planningContext";
import { useCards } from "@/hooks/useCards";
import { categoryService } from "@/services/categoryService";
import { accountService } from "@/services/accountService";
import { dashboardService } from "@/services/dashboardService";
import { planningService } from "@/services/planningService";
import { cardService } from "@/services/cardService";

vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { id: "consumers" }, isLoading: false }) }));
vi.mock("@/contexts/userContext", () => ({ useUserContext: () => ({ user: { id: "consumers" }, isLoading: false }) }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({ error: vi.fn() }) }));
vi.mock("@/services/categoryService", () => ({ categoryService: { getAll: vi.fn().mockResolvedValue({ data: [] }) } }));
vi.mock("@/services/transactionService", () => ({ transactionService: { getAll: vi.fn().mockResolvedValue({ data: { content: [] } }) } }));
vi.mock("@/services/accountService", () => ({ accountService: { getAll: vi.fn(),getPosition:vi.fn() } }));
vi.mock("@/services/planningService", () => ({ planningService: { getByMonth: vi.fn() } }));
vi.mock("@/services/dashboardService", () => ({ dashboardService: { getMonthlyFlow: vi.fn(), getWealthChart: vi.fn() } }));
vi.mock("@/services/cardService", () => ({ cardService: { getAll: vi.fn(), getInvoiceDetails: vi.fn() } }));

function Providers({ children }: { children: ReactNode }) {
  return <FinanceProvider><DashboardProvider><PlanningProvider>{children}</PlanningProvider></DashboardProvider></FinanceProvider>;
}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-09-08T12:00:00Z"));
  vi.mocked(accountService.getAll).mockResolvedValue({ status: 200, data: [{ id: "a", name: "Synthetic", balance: 900, type: "CHECKING", color: "#111", isArchived: false }] });
  vi.mocked(accountService.getPosition).mockResolvedValue({status:200,data:{asOfDate:"2026-09-08",totalBalance:"900.00",checkingBalance:"900.00",archivedBalance:"0.00",outsideSupportedRange:false,accounts:[]}});
  vi.mocked(cardService.getAll).mockResolvedValue({ status: 200, data: [] });
  vi.mocked(planningService.getByMonth).mockResolvedValue({ status: 200, data: { items: [], incomeForecast: 0 } });
  vi.mocked(dashboardService.getMonthlyFlow).mockResolvedValue({ status: 200, data: { income: 0, expense: 100, balance: -100, percentage: 0 } });
  vi.mocked(dashboardService.getWealthChart).mockResolvedValue({ status: 200, data: [{ label: "current", valor: 900 }] });
});
afterEach(() => vi.useRealTimers());

test.each(["accounts", "dashboard", "planning"] as const)("R03: falha de %s impede reconciliação e recuperação atualiza providers reais", async consumer => {
  const view = renderHook(() => ({ cards: useCards(), finance: useFinanceContext(), dashboard: useDashboardContext(), planning: usePlanningContext() }), { wrapper: Providers });
  await act(async () => vi.advanceTimersByTimeAsync(350));
  const failure = new Error(`503 ${consumer}`);
  if (consumer === "accounts") vi.mocked(accountService.getAll).mockRejectedValueOnce(failure);
  if (consumer === "dashboard") vi.mocked(dashboardService.getMonthlyFlow).mockRejectedValueOnce(failure);
  if (consumer === "planning") vi.mocked(planningService.getByMonth).mockRejectedValueOnce(failure);
  let outcome!: Promise<unknown>;
  await act(async () => {
    outcome = view.result.current.cards.refreshAll().catch(error => error);
    await vi.advanceTimersByTimeAsync(350);
    expect(await outcome).toBe(failure);
  });
  expect(consumer === "accounts" ? view.result.current.finance.error : consumer === "dashboard" ? view.result.current.dashboard.flowError : view.result.current.planning.error).toBe(failure);
  await act(async () => {
    outcome = view.result.current.cards.refreshAll();
    await vi.advanceTimersByTimeAsync(350);
    await outcome;
  });
  expect(view.result.current.finance.error).toBeNull();
  expect(view.result.current.dashboard.flowError).toBeNull();
  expect(view.result.current.planning.error).toBeNull();
  expect(view.result.current.finance.saldoTotal).toBe(900);
  expect(view.result.current.dashboard.flowData.expense).toBe(100);
  expect(view.result.current.dashboard.chartData).toEqual([{ label: "current", valor: 900 }]);
});

test("compartilha categorias e atualiza saldos sem repetir a busca de categorias", async () => {
  const get = vi.mocked(categoryService.getAll);
  get.mockClear();
  get.mockResolvedValue({ status: 200, data: [
    { id: "expense", name: "Compras", type: "EXPENSE", icon: "Tag", color: "#000" },
    { id: "income", name: "Salário", type: "INCOME", icon: "Tag", color: "#000" },
  ] });
  const view = renderHook(() => ({ finance: useFinanceContext(), planning: usePlanningContext() }), { wrapper: Providers });
  await act(async () => vi.advanceTimersByTimeAsync(350));
  expect(view.result.current.planning.categories.map(c => c.id)).toEqual(["expense"]);
  vi.mocked(accountService.getAll).mockClear();
  await act(async () => view.result.current.finance.refresh());
  expect(accountService.getAll).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTimeAsync(300_000));
  await act(async () => view.result.current.finance.refresh());
  expect(get).toHaveBeenCalledTimes(2);
});

test("CF038: domínios inativos não antecipam leitura e a reconciliação explícita continua obrigatória", async () => {
  const flow = vi.mocked(dashboardService.getMonthlyFlow).mockClear();
  const plan = vi.mocked(planningService.getByMonth).mockClear();
  const accounts = vi.mocked(accountService.getAll).mockClear();
  const view = renderHook(() => useCards(), { wrapper: ({ children }) =>
    <FinanceProvider><DashboardProvider active={false}><PlanningProvider active={false}>
      {children}
    </PlanningProvider></DashboardProvider></FinanceProvider> });
  await act(async () => vi.advanceTimersByTimeAsync(350));
  expect(flow).not.toHaveBeenCalled();
  expect(plan).not.toHaveBeenCalled();
  expect(accounts).toHaveBeenCalledTimes(1);
  await act(async () => {
    const result = view.result.current.refreshAll();
    await vi.advanceTimersByTimeAsync(350);
    await result;
  });
  expect(flow).toHaveBeenCalledTimes(1);
  expect(plan).toHaveBeenCalledTimes(1);
  expect(accounts).toHaveBeenCalledTimes(2);
});

test("CF038: notificações síncronas de gravação compartilham a releitura, a próxima gravação invalida", async () => {
  const accounts = vi.mocked(accountService.getAll).mockClear();
  renderHook(() => useFinanceContext(), { wrapper: FinanceProvider });
  await act(async () => {
    window.dispatchEvent(new Event("refreshFinance"));
    window.dispatchEvent(new Event("refreshFinance"));
  });
  expect(accounts).toHaveBeenCalledTimes(2);
  await act(async () => { window.dispatchEvent(new Event("refreshFinance")); });
  expect(accounts).toHaveBeenCalledTimes(3);
});

test("CF038: gráfico do período selecionado é relido após lançamento", async () => {
  const chart = vi.mocked(dashboardService.getWealthChart).mockClear();
  const view = renderHook(() => useDashboardContext(), { wrapper: Providers });
  await act(async () => view.result.current.fetchChartData("1Y"));
  await act(async () => { window.dispatchEvent(new Event("refreshExtract")); });
  expect(chart).toHaveBeenCalledTimes(2);
  expect(chart.mock.calls[1][0]).toBe("1Y");
});

test("CF038: falha de categorias no planejamento permite nova tentativa", async () => {
  const failure = Object.assign(new Error("Categorias"), { status: 403 });
  vi.mocked(categoryService.getAll).mockRejectedValueOnce(failure)
    .mockResolvedValueOnce({ status: 200, data: [{ id: "x", name: "Teste", type: "EXPENSE", icon: "Tag", color: "#000" }] });
  const view = renderHook(() => usePlanningContext(), { wrapper: Providers });
  await act(async () => vi.advanceTimersByTimeAsync(350));
  expect(view.result.current.error).toBe(failure);
  await act(async () => {
    const retry = view.result.current.refreshPlanning(true, false);
    await vi.advanceTimersByTimeAsync(350);
    await retry;
  });
  expect(view.result.current.error).toBeNull();
  expect(view.result.current.categories.map(c => c.id)).toEqual(["x"]);
});

test("CF038: a reconciliação de cartões absorve a notificação financeira do mesmo evento", async () => {
  const accounts = vi.mocked(accountService.getAll).mockClear();
  const view = renderHook(() => useFinanceContext(), { wrapper: Providers });
  await act(async () => vi.advanceTimersByTimeAsync(350));
  await act(async () => {
    window.dispatchEvent(new Event("refreshFinance"));
    await view.result.current.refresh(true);
  });
  expect(accounts).toHaveBeenCalledTimes(2);
});
