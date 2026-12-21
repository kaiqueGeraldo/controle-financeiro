import { act, renderHook } from "@testing-library/react";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { useExtract } from "@/hooks/useExtract";

const api = vi.hoisted(() => ({
  list: vi.fn(), totals: vi.fn(), update: vi.fn(), owner: "a", accounts: [{ id: "bank" }],
}));
vi.mock("@/services/transactionService", () => ({
  transactionService: { getAll: api.list, getSummary: api.totals, update: api.update },
}));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { id: api.owner }, isLoading: false }) }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({ error: vi.fn() }) }));
vi.mock("@/hooks/useFinanceData", () => ({
  useFinanceData: () => ({ accounts: api.accounts, categories: [], isLoading: false, refresh: vi.fn() }),
}));

const page = (id: string, number = 0) => ({ data: {
  content: [{ id, date: "2026-12-04", description: id }], page: { number, totalPages: 2 },
} });
beforeEach(() => {
  vi.clearAllMocks();
  api.owner = "a";
  api.accounts = [{ id: "bank" }];
  api.list.mockImplementation(async ({ page: n }) => page("row-" + api.list.mock.calls.length, n));
  api.totals.mockImplementation(async () => ({ data: { balance: api.totals.mock.calls.length } }));
});
afterEach(() => { vi.restoreAllMocks(); });

async function mount() {
  const view = renderHook(useExtract);
  await act(async () => {});
  const pick = (type: "todos" | "EXPENSE" | "INCOME") => act(async () => { view.result.current.setFilterType(type); });
  return { ...view, pick };
}

test("voltar à aba recupera o par lista e resumo sem rede e sem estender a validade", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
  const { result, pick } = await mount();
  await pick("EXPENSE");
  clock.mockReturnValue(25000);
  await pick("todos");
  expect(api.list).toHaveBeenCalledTimes(2);
  expect(api.totals).toHaveBeenCalledTimes(2);
  expect(result.current.groupedTransactions[0].items[0].id).toBe("row-1");
  expect(result.current.summary?.balance).toBe(1);
  await pick("EXPENSE");
  clock.mockReturnValue(31000);
  await pick("todos");
  expect(result.current.summary?.balance).toBe(3);
});

test("mês e conta isolados, remoção de conta e sessão A/B/A invalidam as entradas", async () => {
  const { result, rerender } = await mount();
  await act(async () => result.current.changeMonth(-1));
  await act(async () => result.current.changeMonth(1));
  await act(async () => result.current.setFilterAccountId("bank"));
  expect(api.list).toHaveBeenCalledTimes(3);
  api.accounts = [];
  await act(async () => rerender());
  expect(result.current.summary?.balance).toBe(4);
  api.owner = "b";
  await act(async () => rerender());
  api.owner = "a";
  await act(async () => rerender());
  expect(result.current.summary?.balance).toBe(6);
});

test("mutação e reconciliação forçam releitura de todas as abas ao usá-las", async () => {
  const { result, pick } = await mount();
  await pick("INCOME");
  await pick("todos");
  await act(async () => { await result.current.updateTransaction("row-1", { description: "Novo" }); });
  expect(result.current.summary?.balance).toBe(3);
  await pick("INCOME");
  expect(result.current.summary?.balance).toBe(4);
  await act(async () => result.current.reconcile());
  await pick("todos");
  expect(result.current.summary?.balance).toBe(6);
});

test("a paginação não troca o resumo e não acumula páginas no cache de filtros", async () => {
  const { result, pick } = await mount();
  await act(async () => result.current.loadMore());
  expect(result.current.groupedTransactions[0].items).toHaveLength(2);
  expect(api.totals).toHaveBeenCalledTimes(1);
  await pick("INCOME");
  await pick("todos");
  expect(result.current.groupedTransactions[0].items).toHaveLength(1);
  await act(async () => result.current.loadMore());
  expect(api.list.mock.calls.map(([arg]) => arg.page)).toEqual([0, 1, 0, 1]);
  expect(result.current.summary?.balance).toBe(1);
});

test("volta em cache aborta leitura lenta e resposta tardia não popula o cache", async () => {
  const { result, pick } = await mount();
  let finish!: (value: ReturnType<typeof page>) => void;
  api.list.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await pick("INCOME");
  await pick("todos");
  expect(api.list.mock.calls[1][0].signal.aborted).toBe(true);
  await act(async () => finish(page("atrasada")));
  expect(result.current.summary?.balance).toBe(1);
  await pick("INCOME");
  expect(result.current.groupedTransactions[0].items[0].id).toBe("row-3");
});

test("retenção limitada descarta a combinação mais antiga", async () => {
  const { result } = await mount();
  for (let i = 0; i < 8; i++) await act(async () => result.current.changeMonth(-1));
  for (let i = 0; i < 8; i++) await act(async () => result.current.changeMonth(1));
  expect(api.list).toHaveBeenCalledTimes(10);
});

test("probe: alteração de contas durante leitura não deve repovoar cache anterior", async () => {
  const { result, pick, rerender } = await mount();
  let finish!: (value: ReturnType<typeof page>) => void;
  api.list.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await pick("INCOME");
  api.accounts = [];
  await act(async () => rerender());
  await act(async () => finish(page("antes-de-remover")));
  await pick("todos");
  await pick("INCOME");
  expect(result.current.groupedTransactions[0].items[0].id).not.toBe("antes-de-remover");
});
test("probe: página nova após inclusão externa não deve duplicar o limite da primeira", async () => {
  const { result, pick } = await mount();
  await pick("INCOME");
  await pick("todos");
  api.list.mockResolvedValueOnce(page("row-1", 1));
  await act(async () => result.current.loadMore());
  const ids = result.current.groupedTransactions.flatMap(group=>group.items.map(row=>row.id));
  expect(ids).toEqual(["row-4"]);
  expect(result.current.summary?.balance).toBe(3);
});
test("probe: leitura de A ignorada em A/B/A sem contaminação do cache",async () => {
 const {result, pick, rerender} = await mount();
 let finish!: (value:ReturnType<typeof page>) => void;
 api.list.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
 await pick("INCOME");
 api.owner="b"; await act(async () => rerender());
 api.owner="a"; await act(async () => rerender());
 await act(async () => finish(page("atrasada")));
 await pick("todos"); await pick("INCOME");
 expect(result.current.groupedTransactions[0].items[0].id).toBe("row-4");
});

test("carregar a próxima página preserva uma edição em andamento na primeira", async () => {
  const { result } = await mount();
  let more!: (value: ReturnType<typeof page>) => void;
  let confirm!: () => void;
  api.list.mockReturnValueOnce(new Promise(resolve => { more = resolve; }));
  api.update.mockReturnValueOnce(new Promise<void>(resolve => { confirm = resolve; }));
  await act(async () => result.current.loadMore());
  let mutation!: Promise<void>;
  await act(async () => {
    mutation = result.current.updateTransaction("row-1", { description: "Editada" });
  });
  await act(async () => more(page("outra", 1)));
  const items = result.current.groupedTransactions.flatMap(group => group.items);
  expect(items.find(row => row.id === "row-1")?.description).toBe("Editada");
  expect(items).toHaveLength(2);
  await act(async () => { confirm(); await mutation; });
});

test("A receber usa vencimento, cache próprio e não solicita totais realizados", async () => {
  const { result, pick } = await mount();
  api.list.mockResolvedValueOnce({ data: { content: [
    { id: "parcial", date: "2026-12-02", dueDate: "2026-12-12" },
    { id: "aberto", date: "2026-12-05" },
  ], page: { number: 0, totalPages: 1 } } });
  await act(async () => result.current.setFilterType("RECEIVABLE"));
  expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ receivable: true, type: "INCOME", page: 0 }));
  expect(api.totals).toHaveBeenCalledTimes(1);
  expect(result.current.summary).toBeNull();
  expect(result.current.groupedTransactions.map(g => g.date)).toEqual(["2026-12-05", "2026-12-12"]);
  await pick("INCOME");
  expect(api.totals).toHaveBeenCalledTimes(2);
  await act(async () => result.current.setFilterType("RECEIVABLE"));
  expect(api.list).toHaveBeenCalledTimes(3);
  expect(result.current.summary).toBeNull();
});
