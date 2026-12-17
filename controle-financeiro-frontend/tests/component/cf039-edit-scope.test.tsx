import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { InvoiceDetails } from "@/components/screens/cards/invoiceDetails";
import { PlanningFooter } from "@/components/screens/planning/planningFooter";

vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { privacyMode: false } }) }));

test.each(["trocar", "reabrir"])("limpa limite e compra ao %s cartão", (action) => {
  const save = vi.fn();
  const invoice = (id: string, isOpen = true) => <InvoiceDetails isOpen={isOpen} onClose={vi.fn()}
    card={{ id, name: id, last4Digits: "1111", limit: id === "A" ? 100 : 200, closingDay: 15,
      dueDay: 25, color: "#111", brand: "VISA", currentInvoiceValue: 30 }}
    invoiceData={{ month: 9, year: 2026, status: "OPEN", totalAmount: 30,
      transactions: [{ id: "1", description: "Cinema", amount: 30, date: "2026-09-09" }] }}
    isLoadingInvoice={false} viewDateFormatted="setembro" onChangeMonth={vi.fn()}
    onPay={vi.fn()} onDelete={vi.fn()} onUpdateLimit={save} onUpdateTransaction={save} onDeleteTransaction={vi.fn()} />;
  const view = render(invoice("A"));
  fireEvent.click(screen.getByRole("button", { name: "Editar compra Cinema" }));
  fireEvent.click(screen.getByRole("button", { name: /^Limite:/ }));
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "999" } });
  if (action === "reabrir") view.rerender(invoice("A", false));
  view.rerender(invoice(action === "trocar" ? "B" : "A"));
  expect(screen.queryByRole("spinbutton")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Limite:/ }));
  expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe(action === "trocar" ? "200" : "100");
  expect(save).not.toHaveBeenCalled();
});

test.each(["Escape", "Cancelar edição da receita", "Salvar receita"])("receita devolve foco após %s", async action => {
  const user = userEvent.setup();
  const save = vi.fn().mockResolvedValue(undefined);
  render(<PlanningFooter income={100} expenses={40} remaining={60} onUpdateIncome={save} />);
  const edit = () => screen.getByRole("button", { name: /Editar receita estimada/ });
  await user.click(edit());
  await user.clear(screen.getByRole("spinbutton"));
  await user.keyboard("250");
  if (action === "Escape") await user.keyboard("{Escape}");
  else await user.click(screen.getByRole("button", { name: action }));
  expect(screen.queryByRole("spinbutton")).toBeNull();
  expect(document.activeElement).toBe(edit());
  if (action === "Salvar receita") expect(save).toHaveBeenCalledWith(250);
  else expect(save).not.toHaveBeenCalled();
});
