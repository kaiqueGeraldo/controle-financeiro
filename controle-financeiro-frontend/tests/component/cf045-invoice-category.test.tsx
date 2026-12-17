import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { InvoiceDetails } from "@/components/screens/cards/invoiceDetails";
import type { Category } from "@/types";

vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { privacyMode: false } }) }));

const income: Category = { id: "salary", name: "Salário", type: "INCOME", icon: "", color: "#000" };
const food: Category = { ...income, id: "food", name: "Alimentação", type: "EXPENSE" };
const subscription = { ...food, id: "sub", name: "Assinaturas" };

function edit(id: string | null | undefined, name: string, choices: Category[]) {
  const save = vi.fn(async () => undefined);
  const view = (categories: Category[]) => <InvoiceDetails
    isOpen card={{ id: "c", name: "Teste", last4Digits: "4321", brand: "VISA", limit: 400,
      color: "#000000", closingDay: 20, dueDay: 28, currentInvoiceValue: 50 }}
    invoiceData={{ month: 9, year: 2026, status: "OPEN", totalAmount: 50, transactions: [
      { id: "purchase", description: "Plano", amount: 50, date: "2026-09-02", categoryId: id, categoryName: name },
    ] }}
    categories={categories} isLoadingInvoice={false} viewDateFormatted="setembro 2026"
    onPay={vi.fn()} onClose={vi.fn()} onUpdateLimit={vi.fn()} onDelete={vi.fn()} onChangeMonth={vi.fn()}
    onUpdateTransaction={save}
  />;
  const rendered = render(view(choices));
  fireEvent.click(screen.getByRole("button", { name: "Editar compra Plano" }));
  return {
    select: screen.getByLabelText("Categoria da compra") as HTMLSelectElement,
    save, submit: () => fireEvent.click(screen.getByLabelText("Salvar compra Plano")),
    refresh: (categories: Category[]) => rendered.rerender(view(categories)),
  };
}

test("preserva o ID de Assinaturas entre homônimas e ignora receitas", () => {
  const ui = edit("sub", "Assinaturas", [income, { ...subscription, id: "other" }, subscription]);
  expect(ui.select.value).toBe("sub");
  expect(screen.queryByRole("option", { name: "Salário" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Descrição da compra"), { target: { value: "Plano anual" } });
  ui.submit();
  expect(ui.save).toHaveBeenCalledWith("purchase", { description: "Plano anual" });
});

test("uma categoria ausente da lista mantém a identidade e permite troca explícita", () => {
  const ui = edit("sub", "Assinaturas", [income, food]);
  expect(ui.select.value).toBe("sub");
  expect(ui.select.selectedOptions[0].text).toBe("Assinaturas");
  fireEvent.change(ui.select, { target: { value: "food" } });
  ui.submit();
  expect(ui.save).toHaveBeenCalledWith("purchase", { description: "Plano", categoryId: "food" });
});

test("sem categoria, usa a primeira despesa quando as opções chegam", () => {
  const ui = edit(null, "Geral", [income]);
  expect(ui.select.value).toBe("");
  ui.refresh([income, food, subscription]);
  expect(ui.select.value).toBe("food");
  ui.submit();
  expect(ui.save).toHaveBeenCalledWith("purchase", { description: "Plano", categoryId: "food" });
});

test("resposta antiga sem ID mantém o nome e não substitui o vínculo", () => {
  const ui = edit(undefined, "Assinaturas", [income, food]);
  expect(ui.select.selectedOptions[0].text).toBe("Assinaturas");
  ui.submit();
  expect(ui.save).toHaveBeenCalledWith("purchase", { description: "Plano" });
});
