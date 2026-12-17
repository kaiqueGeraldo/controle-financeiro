import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PayInvoiceModal } from "@/components/forms/payInvoiceModal";
import { cardService } from "@/services/cardService";
import { ApiError } from "@/services/api";

const a = { id: "a", name: "A", type: "CHECKING" as const, color: "BLUE", balance: 200, isArchived: false };
const b = { ...a, id: "b", name: "B" };
const props = {
  isOpen: true, ownerId: "owner", cardId: "card", cardName: "Cartão", month: 9, year: 2026,
  currentInvoiceValue: 100, onClose: vi.fn(), onSuccess: vi.fn(),
};
const account = () => screen.getByLabelText("Pagar com") as HTMLSelectElement;
const confirm = () => screen.getByRole("button", { name: "Confirmar Pagamento" }) as HTMLButtonElement;

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

test("contas tardias preenchem a primeira ativa sem redefinir o valor editado", async () => {
  const pay = vi.spyOn(cardService, "payInvoice").mockResolvedValue({ status: 200, data: { id: "receipt" } });
  const view = render(<PayInvoiceModal {...props} accounts={[]} />);
  expect(confirm().disabled).toBe(true);
  fireEvent.submit(confirm().closest("form")!);
  expect(pay).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Valor do Pagamento"), { target: { value: "45.67" } });
  view.rerender(<PayInvoiceModal {...props} accounts={[{ ...a, isArchived: true }, b]} />);
  expect(account().value).toBe("b");
  expect(confirm().disabled).toBe(false);
  fireEvent.click(confirm());
  await waitFor(() => expect(pay).toHaveBeenCalledWith("card", expect.objectContaining({ accountId: "b", amount: 45.67 })));
});

test("a escolha permanece ao reordenar e exige nova seleção quando a conta desaparece", async () => {
  const pay = vi.spyOn(cardService, "payInvoice").mockResolvedValue({ status: 200, data: { id: "receipt" } });
  const view = render(<PayInvoiceModal {...props} accounts={[a, b]} />);
  fireEvent.change(account(), { target: { value: "b" } });
  view.rerender(<PayInvoiceModal {...props} accounts={[b, a]} />);
  expect(account().value).toBe("b");
  view.rerender(<PayInvoiceModal {...props} accounts={[a]} />);
  expect(account().value).toBe("");
  expect(confirm().disabled).toBe(true);
  fireEvent.submit(confirm().closest("form")!);
  expect(pay).not.toHaveBeenCalled();
  fireEvent.change(account(), { target: { value: "a" } });
  fireEvent.click(confirm());
  await waitFor(() => expect(pay).toHaveBeenCalledWith("card", expect.objectContaining({ accountId: "a" })));
});

test("conta original ausente não troca a origem em recuperação nem impede consultar recibo", async () => {
  const pay = vi.spyOn(cardService, "payInvoice").mockRejectedValue(new ApiError("Resposta perdida", 502, { requiresReconciliation: true }));
  const receipt = vi.spyOn(cardService, "paymentReceipt").mockResolvedValue({ status: 200, data: { id: "receipt", operationId: "original", amount: 100 } });
  const first = render(<PayInvoiceModal {...props} accounts={[a]} />);
  fireEvent.click(confirm());
  await screen.findByRole("button", { name: "Atualizar dados sem repetir pagamento" });
  const command = pay.mock.calls[0][1];
  first.unmount();
  const close = vi.fn();
  render(<PayInvoiceModal {...props} onClose={close} accounts={[b]} />);
  expect(account().value).not.toBe("b");
  fireEvent.click(screen.getByRole("button", { name: "Atualizar dados sem repetir pagamento" }));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(receipt).toHaveBeenCalledWith("card", command.operationId, expect.any(AbortSignal));
  expect(pay).toHaveBeenCalledOnce();
});
