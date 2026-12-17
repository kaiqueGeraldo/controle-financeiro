import { act, fireEvent, render, renderHook } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { NewTransactionModal } from "@/components/forms/newTransactionModal";
import { TransactionModalManager } from "@/components/modals/managers/transactionModalManager";
import { FinanceProvider } from "@/contexts/financeContext";
import { useCreationIntent } from "@/hooks/useCreationIntent";
import { ApiError, apiRequest } from "@/services/api";
import { accountService } from "@/services/accountService";
import { categoryService } from "@/services/categoryService";

vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { id: "owner", privacyMode: true }, isLoading: false }) }));
const close = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/modals/transactionModalContext", () => ({ useTransactionModalState: () => ({ isNewTransactionOpen: true, closeNewTransaction: close }) }));
vi.mock("@/components/modals/confirmModal", () => ({ ConfirmationModal: () => null }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({ error: vi.fn() }) }));
vi.mock("@/services/accountService", () => ({ accountService: { getAll: vi.fn(), getPosition: vi.fn() } }));
vi.mock("@/services/categoryService", () => ({ categoryService: { getAll: vi.fn() } }));

const code = "TRANSACTION_CREATE_REFERENCE_NOT_FOUND";
const key = "cf-creation:v1:owner:TRANSACTION_CREATE";
const tx = { description: "Compra", amount: "10.00", date: "2026-12-16", type: "EXPENSE" as const, accountId: "a", categoryId: "c", isPaid: true };
const send = () => apiRequest("/transactions", { method: "POST" });
const rejected = (body: string) => new Response(body, { status: 404 });
beforeEach(() => { sessionStorage.clear(); });

test("first rejection refreshes cached references, retains draft and permits a corrected POST with a fresh ID", async () => {
  const category = { id: "c", name: "Compras", type: "EXPENSE" as const, icon: "Tag", color: "#000" };
  const categories = vi.mocked(categoryService.getAll)
    .mockResolvedValueOnce({ status: 200, data: [category] })
    .mockResolvedValueOnce({ status: 200, data: [{ ...category, id: "new", name: "Outros" }] });
  const accounts = vi.mocked(accountService.getAll).mockResolvedValue({ status: 200, data: [
    { id: "a", name: "Conta", balance: 100, type: "CHECKING", color: "#000", isArchived: false },
  ] });
  vi.mocked(accountService.getPosition).mockResolvedValue({ status: 200, data: { asOfDate: tx.date, totalBalance: "100.00", checkingBalance: "100.00", archivedBalance: "0.00", outsideSupportedRange: false, accounts: [] } });
  let finish!: (response: Response) => void;
  const fetch = vi.fn().mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(rejected("{}"));
  vi.stubGlobal("fetch", fetch);
  const view = render(<FinanceProvider><TransactionModalManager /></FinanceProvider>);
  await view.findByText("Compras");
  const change = (label: string, value: string) => fireEvent.change(view.getByLabelText(label), { target: { value } });
  change("Valor do lançamento", tx.amount);
  change("Descrição do lançamento", tx.description);
  change("Data do lançamento", tx.date);
  change("Conta do lançamento", tx.accountId);
  change("Categoria do lançamento", tx.categoryId);
  const submit = () => act(async () => { fireEvent.submit(view.getByLabelText("Valor do lançamento").closest("form")!); });
  await submit();
  const closeButton = view.getByLabelText("Fechar modal") as HTMLButtonElement;
  fireEvent.click(closeButton);
  fireEvent.click(view.getByRole("dialog").parentElement!);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(close).not.toHaveBeenCalled();
  expect(closeButton.disabled).toBe(true);
  await act(async () => finish(rejected(JSON.stringify({ code, status: 404, message: "private" }))));
  expect(closeButton.disabled).toBe(false);
  expect(view.getByText(/Transação não criada/)).toBeTruthy();
  expect(view.queryByText("Compras")).toBeNull();
  expect((view.getByLabelText("Categoria do lançamento") as HTMLSelectElement).value).toBe("");
  expect(accounts).toHaveBeenCalledTimes(2);
  expect(categories).toHaveBeenCalledTimes(2);
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
  change("Categoria do lançamento", "new");
  await submit();
  const [first, second] = fetch.mock.calls.map(([, options]) => JSON.parse(options.body));
  expect(second).toMatchObject({ ...tx, categoryId: "new" });
  expect(second.operationId).not.toBe(first.operationId);
  expect(sessionStorage.getItem(key)).not.toBeNull();
  expect(view.queryByText("Atualizar contas e categorias")).toBeNull();
  fireEvent.click(closeButton);
  expect(close).toHaveBeenCalledOnce();
});

test.each([400, 422])("rejection %s offers a manual refresh without substituting selections", async status => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response("{}", { status }));
  vi.stubGlobal("fetch", fetch);
  const reload = vi.fn().mockResolvedValue(undefined);
  const account = { id: "a", name: "Conta", balance: 100, type: "CHECKING" as const, color: "#000", isArchived: false };
  const category = { id: "c", name: "Compras", type: "EXPENSE" as const, icon: "Tag", color: "#000" };
  const modal = (id: string) => <NewTransactionModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} onReloadData={reload}
    accounts={id === "a" ? [account] : [{ ...account, isArchived: true }, { ...account, id }]} categories={[category]} />;
  const view = render(modal("a"));
  const change = (label: string, value: string) => fireEvent.change(view.getByLabelText(label), { target: { value } });
  change("Valor do lançamento", tx.amount);
  change("Descrição do lançamento", tx.description);
  change("Conta do lançamento", tx.accountId);
  change("Categoria do lançamento", tx.categoryId);
  await act(async () => { fireEvent.submit(view.getByLabelText("Valor do lançamento").closest("form")!); });
  expect(reload).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Atualizar contas e categorias"));
  expect(reload).toHaveBeenCalledOnce();
  view.rerender(modal("other"));
  expect((view.getByLabelText("Conta do lançamento") as HTMLSelectElement).value).toBe("");
  expect((view.getByLabelText("Categoria do lançamento") as HTMLSelectElement).value).toBe("c");
  fireEvent.click(view.getByText("Salvar Transação"));
  expect(fetch).toHaveBeenCalledOnce();
});

test.each(["{}", '{"code":"OTHER"}', JSON.stringify({ error: { code, fieldErrors: [] } }),
  JSON.stringify({ ["__proto__"]: { code } }), '{"code":"OTHER","code":"' + code + '"}'])("ambiguous 404 stays pending %s", async body => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(rejected(body)));
  const { result } = renderHook(() => useCreationIntent("TRANSACTION_CREATE"));
  await act(async () => { expect(await result.current.start(tx, send)).toBe("unknown"); });
  expect(sessionStorage.getItem(key)).not.toBeNull();
});

test("reconciliation, retry and receipt lookup preserve the original intention even with this code", async () => {
  const { result } = renderHook(() => useCreationIntent("TRANSACTION_CREATE"));
  const uncertain = vi.fn().mockRejectedValue(new ApiError("", 404, { code, requiresReconciliation: true }));
  await act(async () => { expect(await result.current.start(tx, uncertain)).toBe("unknown"); });
  const saved = sessionStorage.getItem(key);
  expect(saved).not.toBeNull();
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => rejected(JSON.stringify({ code }))));
  await act(async () => { expect(await result.current.retry(send)).toBe("unknown"); });
  await act(async () => { expect(await result.current.recover()).toBe("unknown"); });
  expect(sessionStorage.getItem(key)).toBe(saved);
});

test("investment never treats the transaction code as a definitive rejection", async () => {
  const { result } = renderHook(() => useCreationIntent("INVESTMENT_OPERATION"));
  const buy = { investmentId: "asset", type: "BUY" as const, quantity: 2, price: 100, fees: 0, date: tx.date, accountId: "a" };
  await act(async () => {
    expect(await result.current.start(buy, vi.fn().mockRejectedValue(new ApiError("", 404, { code })))).toBe("unknown");
  });
  expect(result.current.pending).not.toBeNull();
});
