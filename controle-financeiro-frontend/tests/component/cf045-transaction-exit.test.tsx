import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { TransactionModalManager } from "@/components/modals/managers/transactionModalManager";
import { TransactionModalProvider, useTransactionModals } from "@/contexts/modals/transactionModalContext";
import { transactionService } from "@/services/transactionService";

const state = vi.hoisted(() => ({ owner: "A", reduced: false, removeExpense: false, refresh: vi.fn(), unsubscribe: vi.fn() }));
vi.mock("framer-motion", async original => ({
  ...await original<typeof import("framer-motion")>(), useReducedMotion: () => state.reduced,
}));
vi.mock("@/actions/sessionBoundary", () => ({ subscribeToSessionChange: () => state.unsubscribe }));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { id: state.owner, privacyMode: false } }) }));
vi.mock("@/hooks/useFinanceData", () => ({ useFinanceData: () => ({
  accounts: [{ id: "account", name: "Conta", balance: 1000 }],
  categories: [
    ...(state.removeExpense ? [] : [{ id: "category", name: "Categoria", type: "EXPENSE" }]),
    { id: "income", name: "Salário", type: "INCOME" },
  ],
  refresh: state.refresh,
}) }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({ error: vi.fn() }) }));
vi.mock("@/services/transactionService", () => ({ transactionService: { create: vi.fn() } }));

function Trigger() {
  const { openNewTransaction, closeNewTransaction } = useTransactionModals();
  return <>
    <button onClick={openNewTransaction}>Abrir</button>
    <button onClick={closeNewTransaction}>Fechar pelo contexto</button>
  </>;
}

function Host() {
  return <TransactionModalProvider><Trigger /><TransactionModalManager /></TransactionModalProvider>;
}

function open() {
  const opener = screen.getByText("Abrir");
  opener.focus();
  fireEvent.click(opener);
  return opener;
}
const amount = () => screen.getByPlaceholderText("0,00") as HTMLInputElement;
const close = () => fireEvent.keyDown(document, { key: "Escape" });

beforeEach(() => {
  state.owner = "A";
  state.reduced = false;
  state.removeExpense = false;
  sessionStorage.clear();
  vi.clearAllMocks();
});

test("Escape restaura o foco e mantém a camada inerte até liberar o formulário e a inscrição", async () => {
  render(<Host />);
  const opener = open();
  const dialog = screen.getByRole("dialog", { name: "Nova Transação" });
  await waitFor(() => expect(dialog.parentElement?.style.opacity).toBe("1"));
  expect(dialog.contains(document.activeElement)).toBe(true);
  close();
  expect(document.activeElement).toBe(opener);
  expect(dialog.isConnected).toBe(true);
  expect(dialog.closest("[inert]")).not.toBeNull();
  await waitFor(() => expect(dialog.isConnected).toBe(false));
  expect(state.unsubscribe).toHaveBeenCalledOnce();
});

test("reabrir durante a saída e trocar de usuário não reaproveita os campos", () => {
  const view = render(<Host />);
  open();
  const previous = amount();
  fireEvent.change(previous, { target: { value: "91.25" } });
  fireEvent.click(screen.getByText("Receita"));
  close();
  open();
  expect(previous.isConnected).toBe(false);
  expect(amount().value).toBe("");
  expect(screen.getByText("Despesa").getAttribute("aria-pressed")).toBe("true");
  fireEvent.change(amount(), { target: { value: "123" } });
  state.owner = "B";
  view.rerender(<Host />);
  expect(amount().value).toBe("");
});

test("resposta tardia não fecha a reabertura, e a intenção permanece restrita ao dono", async () => {
  let finish!: (value: never) => void;
  vi.mocked(transactionService.create).mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const view = render(<Host />);
  open();
  fireEvent.change(amount(), { target: { value: "25" } });
  fireEvent.change(screen.getByPlaceholderText("Ex: Mercado, Salário..."), { target: { value: "Teste" } });
  fireEvent.change(screen.getByLabelText("Categoria do lançamento"), { target: { value: "category" } });
  fireEvent.change(screen.getByLabelText("Conta do lançamento"), { target: { value: "account" } });
  fireEvent.submit(amount().closest("form")!);
  expect(transactionService.create).toHaveBeenCalledOnce();
  const original = screen.getByRole("dialog");
  const key = "cf-creation:v1:A:TRANSACTION_CREATE";
  const saved = sessionStorage.getItem(key);
  expect(saved).not.toBeNull();
  close();
  expect(original.isConnected).toBe(true);
  expect(original.closest("[inert]")).toBeNull();
  expect((screen.getByLabelText("Fechar modal") as HTMLButtonElement).disabled).toBe(true);

  fireEvent.click(screen.getByText("Fechar pelo contexto"));
  expect(original.closest("[inert]")).not.toBeNull();
  open();
  const reopened = screen.getByRole("dialog");
  expect(original.isConnected).toBe(false);
  expect((screen.getByLabelText("Fechar modal") as HTMLButtonElement).disabled).toBe(false);
  const command = vi.mocked(transactionService.create).mock.calls[0][0];
  await act(async () => finish({ status: 200, data: { ...command, id: "10000000-0000-4000-8000-000000000001",
    amount: 25, status: "SETTLED", origin: "USER", isSystemManaged: false } } as never));
  expect(screen.getByRole("dialog")).toBe(reopened);
  expect(sessionStorage.getItem(key)).toBe(saved);
  expect(transactionService.create).toHaveBeenCalledOnce();
  expect(screen.getByText("Repetir a mesma intenção")).toBeTruthy();
  expect(state.refresh).not.toHaveBeenCalled();
  state.owner = "B";
  view.rerender(<Host />);
  expect(screen.queryByText("Repetir a mesma intenção")).toBeNull();
  expect(amount().value).toBe("");
});

test("movimento reduzido não usa deslocamento e desmonta ao fechar", async () => {
  state.reduced = true;
  render(<Host />);
  open();
  const dialog = screen.getByRole("dialog", { name: "Nova Transação" });
  expect(dialog.style.transform).toBe("");
  expect(dialog.parentElement?.style.opacity).toBe("");
  fireEvent.click(screen.getByLabelText("Fechar modal"));
  await waitFor(() => expect(dialog.isConnected).toBe(false));
  expect(state.unsubscribe).toHaveBeenCalledOnce();
});

test("trocar de tipo ou perder a categoria limpa a seleção e impede reenviar o ID anterior", async () => {
  vi.mocked(transactionService.create).mockResolvedValue({ status: 200, data: {} } as never);
  const view = render(<Host />);
  open();
  const category = () => screen.getByLabelText("Categoria do lançamento") as HTMLSelectElement;
  fireEvent.change(category(), { target: { value: "category" } });
  fireEvent.click(screen.getByText("Receita"));
  fireEvent.change(category(), { target: { value: "income" } });
  fireEvent.click(screen.getByText("Despesa"));
  expect(category().value).toBe("");
  fireEvent.click(screen.getByText("Receita"));
  expect(category().value).toBe("");
  fireEvent.click(screen.getByText("Despesa"));
  fireEvent.change(category(), { target: { value: "category" } });
  state.removeExpense = true;
  view.rerender(<Host />);
  state.removeExpense = false;
  view.rerender(<Host />);
  expect(category().value).toBe("");
  fireEvent.click(screen.getByText("Receita"));
  fireEvent.change(category(), { target: { value: "income" } });
  fireEvent.change(amount(), { target: { value: "12" } });
  fireEvent.change(screen.getByPlaceholderText("Ex: Mercado, Salário..."), { target: { value: "Teste" } });
  fireEvent.change(screen.getByLabelText("Conta do lançamento"), { target: { value: "account" } });
  await act(async () => { fireEvent.submit(amount().closest("form")!); });
  expect(transactionService.create).toHaveBeenCalledWith(expect.objectContaining({ type: "INCOME", categoryId: "income" }));
});
