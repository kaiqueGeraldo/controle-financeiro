import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { InvoiceDetails } from "@/components/screens/cards/invoiceDetails";

vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { privacyMode: false } }) }));

test("CF039: ações identificam a compra e cancelar não salva", () => {
  const update = vi.fn(), remove = vi.fn();
  render(<InvoiceDetails isOpen onClose={vi.fn()}
    card={{ id: "card", name: "Teste", last4Digits: "4242", limit: 1000, closingDay: 20,
      dueDay: 28, color: "#111", brand: "VISA", currentInvoiceValue: 100 }}
    invoiceData={{ month: 9, year: 2026, status: "OPEN", totalAmount: 100,
      transactions: ["Livraria", "Cinema"].map((description, i) => ({
        id: String(i), description, amount: 50, date: "2026-09-01",
      })) }}
    isLoadingInvoice={false} viewDateFormatted="setembro de 2026" onChangeMonth={vi.fn()}
    onPay={vi.fn()} onDelete={vi.fn()} onUpdateLimit={vi.fn()}
    onUpdateTransaction={update} onDeleteTransaction={remove} />);
  const action = (name: string) => screen.getByRole("button", { name });
  fireEvent.click(action("Editar compra Cinema"));
  expect(screen.getByRole("textbox", { name: "Descrição da compra" })).toBe(document.activeElement);
  expect(screen.getByRole("combobox", { name: "Categoria da compra" })).toBeTruthy();
  expect(action("Salvar compra Cinema")).toBeTruthy();
  fireEvent.click(action("Cancelar edição de Cinema"));
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(action("Excluir compra Livraria"));
  expect(remove).toHaveBeenCalledWith("0");
  fireEvent.click(screen.getByRole("button", { name: /^Limite:/ }));
  expect(action("Salvar limite")).toBeTruthy();
  fireEvent.click(action("Cancelar edição do limite"));
});
