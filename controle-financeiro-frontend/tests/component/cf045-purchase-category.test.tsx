import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { NewCardTransactionModal } from "@/components/forms/newCardTransactionModal";
import { cardService } from "@/services/cardService";
import type { Category } from "@/types";

vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({ error: vi.fn() }) }));

const expense: Category = { id: "expense", name: "Assinaturas", icon: "Tag", color: "#333", type: "EXPENSE" };
const income: Category = { ...expense, id: "income", name: "Salário", type: "INCOME" };
const transfer: Category = { ...expense, id: "transfer", name: "Transferência", type: "TRANSFER" };
const other = { ...expense, id: "other", name: "Mercado" };

async function setup(categories: Category[]) {
  vi.spyOn(cardService, "getAll").mockResolvedValue({ status: 200, data: [{
    id: "card", name: "Teste", last4Digits: "1234", limit: 500, closingDay: 20, dueDay: 28,
    color: "#222", brand: "VISA", currentInvoiceValue: 0,
  }] });
  const create = vi.spyOn(cardService, "createTransaction").mockResolvedValue({ status: 200, data: {} });
  const modal = (items: Category[]) => <NewCardTransactionModal isOpen defaultCardId="card"
    categories={items} onClose={vi.fn()} onSuccess={vi.fn()} />;
  const view = render(modal(categories));
  await waitFor(() => expect((screen.getByLabelText("Cartão") as HTMLSelectElement).value).toBe("card"));
  return { create, refresh: (items: Category[]) => view.rerender(modal(items)) };
}

test("a nova compra mostra apenas despesas e envia o ID escolhido", async () => {
  const { create } = await setup([income, expense, transfer, other]);
  expect(screen.queryByRole("option", { name: "Salário" })).toBeNull();
  expect(screen.queryByRole("option", { name: "Transferência" })).toBeNull();
  for (const label of ["Data", "Hora", "Parcelas", "Cartão"]) expect(screen.getByLabelText(label)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Valor da Compra"), { target: { value: "9.90" } });
  fireEvent.change(screen.getByLabelText("O que você comprou?"), { target: { value: "Compra" } });
  fireEvent.change(screen.getByLabelText("Categoria"), { target: { value: "other" } });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar Compra" }));
  await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ categoryId: "other" })));
});

test("categoria indisponível ou removida impede envio inclusive pelo submit do formulário", async () => {
  const { create, refresh } = await setup([income]);
  const button = screen.getByRole("button", { name: "Confirmar Compra" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  fireEvent.submit(button.closest("form")!);
  expect(create).not.toHaveBeenCalled();
  refresh([income, expense, other]);
  const select = screen.getByLabelText("Categoria") as HTMLSelectElement;
  expect(select.value).toBe("expense");
  fireEvent.change(select, { target: { value: "other" } });
  refresh([expense, { ...other, type: "INCOME" }]);
  expect(select.value).toBe("");
  fireEvent.submit(button.closest("form")!);
  expect(create).not.toHaveBeenCalled();
});
