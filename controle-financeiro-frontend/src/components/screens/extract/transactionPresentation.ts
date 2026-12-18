import type { Transaction } from "@/types";
import { formatCurrency } from "@/utils/format";

function signedCash(tx: Transaction) {
  if (tx.cashDelta !== undefined) return tx.cashDelta;
  if (tx.origin === "ACCOUNT_OPENING") return 0;
  const cash = tx.cashAmount ?? tx.amount;
  if (cash === 0) return 0;
  if (tx.type === "TRANSFER" && !tx.transferDirection) return null;
  const incoming = tx.type === "TRANSFER" ? tx.transferDirection === "INBOUND" : tx.type === "INCOME";
  return incoming !== (tx.origin === "REVERSAL") ? cash : -cash;
}

export function transactionPresentation(tx: Transaction) {
  const original = formatCurrency(tx.amount);
  switch (tx.status) {
    case "CANCELLED":
    case "FULFILLED":
      return { cash: null, label: tx.status === "CANCELLED" ? "Previsão cancelada" : "Previsão realizada",
        amount: "Sem efeito no caixa", secondary: "Original: " + original };
    case "PARTIALLY_SETTLED":
      return { cash: null, label: "Baixa parcial",
        amount: "Em aberto: " + (tx.remainingAmount == null ? "—" : formatCurrency(tx.remainingAmount)),
        secondary: "Original: " + original };
    case "PENDING":
      return { cash: null, label: "Previsto", amount: "Previsto: " + original, secondary: null };
  }
  const cash = signedCash(tx);
  return {
    cash,
    label: tx.status === "REVERSED" ? "Estornado" : tx.status === "SETTLED" ? "Realizado" : null,
    amount: cash === null ? "Caixa indisponível"
      : (cash < 0 ? "- " : cash > 0 ? "+ " : "") + formatCurrency(Math.abs(cash)),
    secondary: cash !== null && Math.abs(cash) !== tx.amount ? "Bruto: " + original : null,
  };
}
