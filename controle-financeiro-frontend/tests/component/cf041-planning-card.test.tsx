import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { usePlanning } from "@/hooks/usePlanning";
import { PlanningFooter } from "@/components/screens/planning/planningFooter";
import { PlanningDetails } from "@/components/screens/planning/planningDetails";
import { InvoiceDetails } from "@/components/screens/cards/invoiceDetails";
import { PayInvoiceModal } from "@/components/forms/payInvoiceModal";
import { cardService } from "@/services/cardService";
import { apiRequest } from "@/services/api";

const plan = vi.hoisted(() => ({
  dateRef: new Date(2028, 1, 1), incomeForecast: 0.30,
  items: [{ id: "a", amount: 0.10, status: "PAID" }, { id: "b", amount: 0.20, status: "PENDING" }],
}));
vi.mock("@/contexts/planningContext", () => ({ usePlanningContext: () => plan }));
vi.mock("@/contexts/modals/planningModalContext", () => ({ usePlanningModals: () => ({}) }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({}) }));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { id: "owner", privacyMode: false } }) }));
vi.mock("@/services/api", async importOriginal => ({
  ...await importOriginal<typeof import("@/services/api")>(), apiRequest: vi.fn(),
}));

test("planejado soma pagos e pendentes uma vez e evita zero negativo", () => {
  const { result } = renderHook(usePlanning);
  expect(result.current.totals).toEqual({ expenses: 0.30, remaining: 0 });
});

test("receita apagada não é zero, mas zero explícito é válido", async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  render(<PlanningFooter income={120} expenses={80} remaining={40} onUpdateIncome={save} />);
  fireEvent.click(screen.getByRole("button", { name: /Editar receita/ }));
  const field = screen.getByRole("spinbutton");
  const submit = screen.getByRole("button", { name: "Salvar receita" });
  for (const value of ["", "-1", "0.005"]) {
    fireEvent.change(field, { target: { value } });
    fireEvent.click(submit);
    expect(save).not.toHaveBeenCalled();
  }
  fireEvent.change(field, { target: { value: "0" } });
  fireEvent.click(submit);
  expect(save).toHaveBeenCalledWith(0);
  await screen.findByRole("button", { name: /Editar receita/ });
});

test.each(["totalAmount", "payableAmount"])("não presume saldo ou consumo sem %s", async field => {
  vi.mocked(apiRequest).mockResolvedValueOnce({ status: 200, data: { totalAmount: 125, payableAmount: 25, [field]: null } });
  await expect(cardService.getInvoiceDetails("card", 12, 2026)).rejects.toThrow();
});

test("pagamento parcial não altera o valor original da compra", async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce({ status: 200, data: { totalAmount: 125, payableAmount: 25 } });
  expect((await cardService.getInvoiceDetails("card", 12, 2026)).data).toMatchObject({totalAmount: 125, payableAmount: 25});
});

const views = {
  fatura: (privacyMode: boolean) => <InvoiceDetails privacyMode={privacyMode} isOpen onClose={vi.fn()}
    card={{ id: "a", name: "Teste", last4Digits: "1234", limit: 500, closingDay: 12, dueDay: 18,
      color: "#111", brand: "VISA", currentInvoiceValue: 125 }}
    invoiceData={{ month: 12, year: 2026, status: "OPEN", totalAmount: 125, payableAmount: 25,
      transactions: [{ id: "t", description: "Teste", amount: 125, date: "2026-12-01" }] }}
    isLoadingInvoice={false} viewDateFormatted="dezembro" onChangeMonth={vi.fn()}
    onPay={vi.fn()} onDelete={vi.fn()} onUpdateLimit={vi.fn()} />,
  pagamento: (privacyMode: boolean) => <PayInvoiceModal privacyMode={privacyMode} isOpen cardId="a" cardName="Teste"
    accounts={[]} currentInvoiceValue={25} originalConsumption={125} month={12} year={2026}
    onClose={vi.fn()} onSuccess={vi.fn()} />,
  planejamento: (privacyMode: boolean) => <PlanningDetails privacyMode={privacyMode} isOpen
    item={{id:"p", description:"Teste", amount:125, dueDate:"2026-12-01", status:"PENDING", categoryId:"a"}}
    categories={[]} onClose={vi.fn()} onUpdate={vi.fn()} onDelete={vi.fn()} />,
};
test.each(Object.entries(views))("ativar privacidade com %s aberto oculta detalhes e ações", (_, view) => {
  const r = render(view(false));
  expect(document.body.textContent).toContain("125,00");
  r.rerender(view(true));
  expect(document.body.textContent).not.toMatch(/R\$|125,00/);
  expect(screen.queryByRole("spinbutton")).toBeNull();
  r.rerender(view(false));
  expect(document.body.textContent).toContain("125,00");
});

test("releitura sem fatura remove valores e impede novo pagamento", () => {
  const modal = (amount: number | null) => <PayInvoiceModal isOpen cardId="c" cardName="Teste"
    accounts={[]} currentInvoiceValue={amount} originalConsumption={amount} month={12} year={2026}
    onClose={vi.fn()} onSuccess={vi.fn()} />;
  const r = render(modal(85.15));
  expect(document.body.textContent).toContain("85,15");
  r.rerender(modal(null));
  expect(document.body.textContent).not.toMatch(/R\$|85,15/);
  expect((screen.getByRole("button", {name:"Confirmar Pagamento"}) as HTMLButtonElement).disabled).toBe(true);
  r.rerender(modal(0));
  expect(document.body.textContent).toContain("0,00");
});

test("consulta de recibo continua disponível mesmo sem fatura", () => {
  const key = "invoice-payment:owner:c:2026:12";
  sessionStorage.setItem(key,"confirmed");
  try {
    render(<PayInvoiceModal isOpen ownerId="owner" cardId="c" cardName="Teste"
      accounts={[]} currentInvoiceValue={null} originalConsumption={null} month={12} year={2026}
      onClose={vi.fn()} onSuccess={vi.fn()} />);
    expect((screen.getByRole("button",{name:/Atualizar dados sem repetir/}) as HTMLButtonElement).disabled).toBe(false);
  } finally { sessionStorage.removeItem(key); }
});

test("salvamento em curso não permite cancelar nem reenviar a receita", () => {
  const save = vi.fn(() => new Promise<void>(()=>{}));
  render(<PlanningFooter income={120} expenses={80} remaining={40} onUpdateIncome={save} />);
  fireEvent.click(screen.getByRole("button", { name: /Editar receita/ }));
  const submit = screen.getByRole("button", { name: "Salvar receita" });
  fireEvent.click(submit);
  fireEvent.click(submit);
  fireEvent.keyDown(screen.getByRole("spinbutton"),{key:"Escape"});
  expect(save).toHaveBeenCalledTimes(1);
  expect((screen.getByRole("button",{name:"Cancelar edição da receita"}) as HTMLButtonElement).disabled).toBe(true);
});
