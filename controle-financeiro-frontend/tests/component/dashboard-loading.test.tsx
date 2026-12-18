import { act, render, renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { DashboardProvider, useDashboardContext } from "@/contexts/dashboardContext";
import { MonthlyFlowCard } from "@/components/screens/dashboard/monthlyFlowCard";
import { GoalsSummary } from "@/components/screens/goals/goalsSummary";

const api = vi.hoisted(() => ({ flow: vi.fn(), recent: vi.fn() }));
vi.mock("@/contexts/userContext", () => ({ useUserContext: () => ({ user: { id: "owner" }, isLoading: false }) }));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { privacyMode: false } }) }));
vi.mock("@/services/transactionService", () => ({ transactionService: { getAll: api.recent } }));
vi.mock("@/services/dashboardService", () => ({ dashboardService: {
  getMonthlyFlow: api.flow, getWealthChart: vi.fn().mockResolvedValue({ data: [] }),
} }));

test("atualização silenciosa assume e encerra a carga inicial de cada leitura", async () => {
  let initialFlow!: (data: unknown) => void;
  let initialRecent!: (data: unknown) => void;
  let nextRecent!: (data: unknown) => void;
  api.flow.mockReturnValueOnce(new Promise(resolve => { initialFlow = resolve; }))
    .mockResolvedValueOnce({ data: { balance: 19 } });
  api.recent.mockReturnValueOnce(new Promise(resolve => { initialRecent = resolve; }))
    .mockReturnValueOnce(new Promise(resolve => { nextRecent = resolve; }));

  const { result } = renderHook(() => useDashboardContext(), { wrapper: DashboardProvider });
  expect(result.current).toMatchObject({ isFlowLoading: true, isRecentLoading: true });
  await act(async () => { window.dispatchEvent(new Event("refreshExtract")); });
  expect(api.flow.mock.calls[0][2].aborted).toBe(true);
  expect(api.recent.mock.calls[0][0].signal.aborted).toBe(true);
  expect(result.current).toMatchObject({ isFlowLoading: false, isRecentLoading: true });
  await act(async () => {
    initialFlow({ data: { balance: 8 } });
    initialRecent({ data: { content: [{ id: "old" }] } });
  });
  expect(result.current.flowData.balance).toBe(19);
  expect(result.current.isRecentLoading).toBe(true);
  await act(async () => { nextRecent({ data: { content: [{ id: "new" }] } }); });
  expect(result.current).toMatchObject({
    isFlowLoading: false, isRecentLoading: false, recentTransactions: [{ id: "new" }],
  });
});

test("barras limitam a escala e só animam a transformação quando permitido", () => {
  const { container } = render(<>
    <MonthlyFlowCard despesas={150} receitas={100} percentual={150} />
    <GoalsSummary totalCurrent={25} totalTarget={100} progress={25} />
  </>);
  const bars = Array.from(container.querySelectorAll<HTMLElement>(".origin-left"));
  expect(bars.map(bar => bar.style.transform)).toEqual(["scaleX(1)", "scaleX(0.25)"]);
  for (const bar of bars) expect(bar.classList.contains("motion-safe:transition-transform")).toBe(true);
});
