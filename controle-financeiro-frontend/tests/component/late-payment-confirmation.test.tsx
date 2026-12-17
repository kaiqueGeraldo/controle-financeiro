import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PayInvoiceModal } from "@/components/forms/payInvoiceModal";
import { cardService } from "@/services/cardService";
import { ApiError } from "@/services/api";

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

test.each(["original", "replaced"] as const)("late payment confirmation respects the %s stored intention", async mode => {
  const key = "invoice-payment:owner:card:2026:9";
  const props = {
    isOpen: true, ownerId: "owner", cardId: "card", cardName: "Cartão", year: 2026, month: 9,
    currentInvoiceValue: 100, onClose: vi.fn(), onSuccess: vi.fn(),
    accounts: [{ id: "account", name: "Conta", balance: 1000, type: "CHECKING" as const, color: "BLUE", isArchived: false }],
  };
  let finish!: () => void;
  const delayed = new Promise<void>(resolve => { finish = resolve; });
  const pay = vi.spyOn(cardService, "payInvoice")
    .mockImplementationOnce(async () => { await delayed; return { status: 200, data: { id: "first" } }; })
    .mockRejectedValueOnce(new ApiError("Resposta perdida", 502, { requiresReconciliation: true }));
  const receipt = vi.spyOn(cardService, "paymentReceipt").mockImplementation(async (_, operationId) =>
    ({ status: 200, data: { id: operationId, operationId, amount: 20 } }));
  const submit = () => {
    fireEvent.change(screen.getByLabelText("Valor do Pagamento"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Pagamento" }));
  };
  const recover = () => act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Atualizar dados sem repetir pagamento" }));
  });

  const first = render(<PayInvoiceModal {...props} />);
  submit();
  first.unmount();
  if (mode === "replaced") {
    const reopened = render(<PayInvoiceModal {...props} />);
    await recover();
    expect(receipt.mock.calls[0][1]).toBe(pay.mock.calls[0][1].operationId);
    expect(sessionStorage.getItem(key)).toBeNull();
    reopened.unmount();
    const second = render(<PayInvoiceModal {...props} currentInvoiceValue={80} />);
    await act(async () => { submit(); });
    expect(pay.mock.calls[1][1].operationId).not.toBe(pay.mock.calls[0][1].operationId);
    second.unmount();
  }

  const saved = sessionStorage.getItem(key + ":intent");
  expect(sessionStorage.getItem(key)).toBe("unknown");
  props.onClose.mockClear();
  props.onSuccess.mockClear();
  await act(async () => { finish(); });
  expect(props.onClose).not.toHaveBeenCalled();
  expect(props.onSuccess).not.toHaveBeenCalled();
  expect(sessionStorage.getItem(key + ":intent")).toBe(saved);
  expect(sessionStorage.getItem(key)).toBe(mode === "original" ? "confirmed" : "unknown");

  render(<PayInvoiceModal {...props} currentInvoiceValue={80} />);
  await recover();
  expect(receipt).toHaveBeenCalledTimes(mode === "original" ? 0 : 2);
  if (mode === "replaced") expect(receipt.mock.calls[1][1]).toBe(pay.mock.calls[1][1].operationId);
  expect(pay).toHaveBeenCalledTimes(mode === "original" ? 1 : 2);
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(sessionStorage.getItem(key + ":intent")).toBeNull();
});
