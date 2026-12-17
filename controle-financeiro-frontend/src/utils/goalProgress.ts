import type { Goal } from "@/types";
import { formatCurrency } from "./format";
import { monetaryAggregate } from "./monetaryAggregate";

export function goalReserve(goal: Goal) {
  if (goal.allocationReconciled === false || goal.allocationReconciled === null) return null;
  return monetaryAggregate([goal.currentValue]);
}

export function reserveLabel(goal: Goal) {
  const amount = goalReserve(goal);
  return "Reservado: " + (amount === null ? "indisponível" : formatCurrency(amount));
}

// Checklist purchases can consume an existing reserve or come from another source.
export function goalProgress(goal: Goal) {
  const list = goal.useChecklist;
  const amount = !list && goal.type === "MONETARY" ? goalReserve(goal) : goal.currentValue;
  if (!list && (!Number.isFinite(amount) || !Number.isFinite(goal.targetValue))) {
    return { current: 0, total: 0, ratio: 0, label: "Progresso indisponível", known: false };
  }
  const total = list ? goal.items?.length ?? 0 : goal.targetValue;
  const current = list
    ? goal.items?.reduce((n, item) => n + Number(item.status === "PURCHASED"), 0) ?? 0
    : goal.currentValue;
  const ratio = total > 0 ? Math.max(0, Math.min(current / total, 1)) : 0;
  const label = !list ? null : !goal.items ? "Lista indisponível" : total === 0 ? "Lista vazia"
    : `${current} de ${total} ${total === 1 ? "item comprado" : "itens comprados"}`;
  return { current, total, ratio, label, known: !list || Array.isArray(goal.items) };
}

// Rounding must not announce completion before the target is reached.
export function formatGoalPercent(percent: number) {
  return percent >= 100 ? "100%" : `${Math.min(Math.round(percent), 99)}%`;
}
