import { render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { ReportingCoverage, Transaction } from "@/types";
import { TransactionDetails } from "@/components/screens/extract/transactionDetails";
import { TransactionItem } from "@/components/screens/extract/transactionItem";
import { ExtractSummary } from "@/components/screens/extract/extractSummary";
import { ExtractFilters } from "@/components/screens/extract/extractFilters";
import { AnnualBalance } from "@/components/screens/annual-summary/annualBalance";
import { AnnualCreditCard } from "@/components/screens/annual-summary/annualCreditCard";
import DashboardScreen from "@/screens/private/dashboard/dashboardScreen";

const state = vi.hoisted(() => ({ privacyMode: false, recent: [] as Transaction[] }));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: state }) }));
vi.mock("@/hooks/useDashboard", () => ({ useDashboard: () => ({
  flowData: { expense: 30.02, income: 100, balance: 67.97, percentage: 30.02, investmentResult: -2.01 },
  recentTransactions: state.recent,
}) }));
vi.mock("@/components/forms/configDashboardModal", () => ({
  DEFAULT_CONFIG: [{ id: "FLOW", visible: true }, { id: "RECENT_TX", visible: true }],
}));
vi.mock("@/hooks/useFinanceData", () => ({ useFinanceData: () => ({ accounts: [], saldoTotal: 0 }) }));
vi.mock("@/hooks/useCards", () => ({ useCards: () => ({ activeCards: [], summary: { totalInvoice: 0 } }) }));
vi.mock("@/hooks/useGoals", () => ({ useGoals: () => ({ goals: [] }) }));
vi.mock("@/hooks/useInvestments", () => ({ useInvestments: () => ({ totalInvestido: 0 }) }));
vi.mock("@/contexts/modals/transactionModalContext", () => ({ useTransactionModals: () => ({}) }));
vi.mock("@/contexts/modals/goalModalContext", () => ({ useGoalModals: () => ({}) }));

const tx: Transaction = {
  id: "tx", description: "Parcela", amount: 100.01, type: "EXPENSE", date: "2026-12-31",
  createdAt: "2026-12-31T00:00:00Z", accountId: "A", accountName: "Conta histórica",
  isPaid: false, cashDelta: 0, cashAmount: 0, status: "PARTIALLY_SETTLED", settledAmount: 40, remainingAmount: 60.01,
};
const coverage: ReportingCoverage = { state: "PARTIAL", requestedFrom: "2026-01-01", requestedThrough: "2026-12-31",
  knownFrom: "2026-10-01", knownThrough: "2026-12-31", unknownSources: 0, reason: "Dados incompletos" };
beforeEach(() => { state.privacyMode = false; state.recent = []; });

test.each(["Extrato", "Dashboard"])("%s distingue saldo de previsão, baixa e cancelamento", surface => {
  state.recent = [tx, { ...tx, id: "cancel", status: "CANCELLED", remainingAmount: 0 },
    { ...tx, id: "paid", date: "2027-01-01", status: "SETTLED", isPaid: true, amount: 40, cashAmount: 40, cashDelta: -40 },
    { ...tx, id: "unknown", remainingAmount: undefined }];
  render(surface === "Dashboard" ? <DashboardScreen /> : <>{state.recent.map(item =>
    <TransactionItem key={item.id} item={item} accountsById={new Map()} isLast onClick={vi.fn()} />)}</>);
  expect(screen.getByText("Em aberto: R$ 60,01")).toBeTruthy();
  expect(screen.getByText("Em aberto: —")).toBeTruthy();
  expect(screen.getByText(/Previsão cancelada/)).toBeTruthy();
  expect(screen.getByText("- R$ 40,00")).toBeTruthy();
  expect(screen.queryByText("Previsto: R$ 100,01")).toBeNull();
  expect(screen.queryByText("R$ 0,00")).toBeNull();
});

test("transferência histórica sem direção não vira entrada e a saída usa caixa líquido", () => {
  const transfer = { ...tx, status: "SETTLED", isPaid: true, type: "TRANSFER", cashDelta: undefined, cashAmount: 90.02 } as const;
  const row = (item: Transaction) => <TransactionItem item={item} accountsById={new Map()} isLast onClick={vi.fn()} />;
  const view = render(row(transfer));
  expect(screen.getByText("Caixa indisponível")).toBeTruthy();
  expect(screen.getByText("Conta histórica")).toBeTruthy();
  view.rerender(row({ ...transfer, transferDirection: "OUTBOUND" }));
  expect(screen.getByText("- R$ 90,02")).toBeTruthy();
  view.rerender(row({ ...transfer, cashDelta: 90.02 }));
  expect(screen.getByText("+ R$ 90,02")).toBeTruthy();
  view.rerender(row({ ...transfer, cashDelta: null, transferDirection: "INBOUND" }));
  expect(screen.getByText("Caixa indisponível")).toBeTruthy();
});

test("o resultado mensal inclui a perda realizada e oculta a proporção no modo privado", () => {
  const view = render(<DashboardScreen />);
  expect(screen.getByText("-R$ 2,01")).toBeTruthy();
  expect(screen.getByText("R$ 67,97")).toBeTruthy();
  const proportion = view.container.querySelector<HTMLElement>('[style*="scaleX"]');
  expect(proportion?.style.transform).toBe(`scaleX(${30.02 / 100})`);
  state.privacyMode = true;
  view.rerender(<DashboardScreen />);
  expect(proportion?.isConnected).toBe(false);
  expect(view.container.querySelector('[style*="scaleX"], [style*="30.02%"]')).toBeNull();
  expect(screen.getByText("-R$ 2,01").closest('[aria-hidden="true"]')).toBeTruthy();
});

test("o filtro selecionado comunica o tipo sem fingir que todas as contas estão incluídas", () => {
  render(<ExtractFilters accounts={[]} filterAccountId="A" filterType="TRANSFER"
    setFilterAccountId={vi.fn()} setFilterType={vi.fn()} />);
  expect(screen.queryByText("Todas as Contas")).toBeNull();
  expect(screen.getByRole("button", { name: "Transferências", pressed: true })).toBeTruthy();
});

test("distingue subtotais parciais, zero observado e resultado desconhecido", () => {
  render(<>
    <ExtractSummary coverage={coverage} entries={null} exits={null} balance={null}
      observed={{ entries: "0.00", exits: "40.01", balance: "-40.01" }} />
    <AnnualBalance coverage={coverage} totalExpense={null} totalIncome={null} annualBalance={null}
      observed={{ expense: "100.01", income: "0.00", balance: null, investmentResult: null, cardConsumption: "60.00" }} />
    <AnnualCreditCard coverage={coverage} totalSpent={null} subscriptionsTotal={null} monthlyAverage={null}
      observed={{ totalSpent: "60.00", subscriptionsTotal: "0.00", monthlyAverage: "5.00" }} />
  </>);
  expect(screen.getAllByText(/parcial/i).length).toBeGreaterThanOrEqual(3);
  expect(screen.getAllByText("R$ 0,00")).toHaveLength(3);
  expect(screen.getByText("R$ -40,01")).toBeTruthy();
  expect(screen.getByText("—")).toBeTruthy();
});

test("detalhe da transferência recebida usa sinal de entrada e identifica o bruto", () => {
  const item: Transaction = { ...tx, type: "TRANSFER", transferDirection: "INBOUND", status: "SETTLED",
    isPaid: true, cashAmount: 90.02, cashDelta: 90.02 };
  render(<TransactionDetails transaction={item} accounts={[]} categories={[]} isOpen onClose={vi.fn()}
    onUpdate={vi.fn()} onDelete={vi.fn()} />);
  expect(screen.getByText("Entrada")).toBeTruthy();
  expect(screen.getByText("+")).toBeTruthy();
  expect(screen.getByText("Valor bruto")).toBeTruthy();
});

test("detalhe da previsão parcial diferencia o original do que falta pagar", () => {
  render(<TransactionDetails transaction={tx} accounts={[]} categories={[]} isOpen onClose={vi.fn()}
    onUpdate={vi.fn()} onDelete={vi.fn()} />);
  expect(screen.getByText("Valor original")).toBeTruthy();
  expect(screen.getByText("Em aberto: R$ 60,01")).toBeTruthy();
});

test("estorno de receita tem saída, previsão cumprida não deixa saldo a pagar", () => {
  const item: Transaction = { ...tx, status: "SETTLED", origin: "REVERSAL", type: "INCOME",
    isPaid: true, cashAmount: 28.76, cashDelta: -28.76 };
  const row = (item: Transaction) => <TransactionItem item={item} accountsById={new Map()} isLast onClick={vi.fn()} />;
  const view = render(row(item));
  expect(screen.getByText("- R$ 28,76")).toBeTruthy();
  view.rerender(row({ ...tx, status: "FULFILLED", remainingAmount: 0 }));
  expect(screen.getByText("Previsão realizada")).toBeTruthy();
  expect(screen.queryByText(/Em aberto|Previsto:/)).toBeNull();
  expect(screen.getByText("Sem efeito no caixa")).toBeTruthy();
});

test("dividendo com retenção exibe bruto e crédito líquido uma vez e protege ambos", () => {
  const item: Transaction = { ...tx, amount: 100, description: "Proventos", type: "INCOME", status: "SETTLED",
    origin: "INVESTMENT_DIVIDEND", cashAmount: 90, cashDelta: 90, isPaid: true };
  const detail = () => <TransactionDetails transaction={item} accounts={[]} categories={[]} isOpen
    onClose={vi.fn()} onUpdate={vi.fn()} onDelete={vi.fn()} />;
  const view = render(detail());
  const amounts = () => [screen.getByText("R$ 100,00"), screen.getByText("Líquido em caixa: + R$ 90,00")];
  expect(screen.getByText("Valor bruto")).toBeTruthy();
  for (const el of amounts()) expect(getComputedStyle(el).visibility).toBe("visible");
  state.privacyMode = true;
  view.rerender(detail());
  for (const el of amounts()) {
    expect(el.closest('[aria-hidden="true"]')).toBeTruthy();
    expect(getComputedStyle(el).visibility).toBe("hidden");
  }
});

test("cor do resultado anual segue o subtotal observado negativo e prioriza o exato", () => {
  const summary = (annualBalance: number | null) => <AnnualBalance totalIncome={null} totalExpense={null}
    annualBalance={annualBalance} coverage={coverage}
    observed={{ income: "0.00", expense: "40.01", balance: "-40.01", investmentResult: "0.00", cardConsumption: "0.00" }} />;
  const view = render(summary(null));
  expect(screen.getByText("R$ -40,01").closest(".text-rose-400")).toBeTruthy();
  view.rerender(summary(0));
  expect(screen.getAllByText("R$ 0,00").some(node => node.closest(".text-blue-400"))).toBe(true);
});
