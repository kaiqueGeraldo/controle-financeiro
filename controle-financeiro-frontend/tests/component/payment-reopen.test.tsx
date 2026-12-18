import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PayInvoiceModal } from "@/components/forms/payInvoiceModal";

test("reabrir pagamento não expõe o valor editado da abertura anterior na mesma fatura", () => {
  const props = {
    ownerId: "payment-owner", cardId: "payment-card", cardName: "Cartão",
    year: 2027, month: 1, accounts: [], onClose: vi.fn(), onSuccess: async () => {},
  };
  const form = (open: boolean, amount: number) => (
    <PayInvoiceModal {...props} isOpen={open} currentInvoiceValue={amount} />
  );
  const view = render(form(true, 100));
  fireEvent.change(screen.getByLabelText("Valor do Pagamento"), { target: { value: "20.00" } });
  view.rerender(form(false, 100));
  view.rerender(form(true, 80));
  expect(screen.getByLabelText<HTMLInputElement>("Valor do Pagamento").value).toBe("80.00");
});
