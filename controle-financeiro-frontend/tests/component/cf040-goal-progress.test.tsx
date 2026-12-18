import { GoalsSummary } from "@/components/screens/goals/goalsSummary";
import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { GoalItem } from "@/components/screens/goals/goalItem";
import { GoalsCard } from "@/components/screens/dashboard/goalsCard";
import type { Goal } from "@/types";

vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { privacyMode: false } }) }));
vi.mock("@/contexts/browserTodayContext", () => ({ useBrowserToday: () => "2026-12-13" }));

const list: Goal = {
  id: "list", type: "MONETARY", title: "Teste", useChecklist: true,
  currentValue: 0, targetValue: 200, deadline: "2027-01-01",
  items: [true, false].map((done, i) => ({
    id: String(i), name: String(i), status: done ? "PURCHASED" : "PENDING",
    estimatedPrice: 100, orderIndex: i, usedGoalBalance: false,
  })),
};

test("CF040: compras contam itens sem fabricar saldo reservado", () => {
  render(<><GoalItem goal={list} onClick={vi.fn()} /><GoalsCard goals={[list]} onNewGoal={vi.fn()} /></>);
  expect(screen.getAllByText("1 de 2 itens comprados")).toHaveLength(2);
  expect(screen.getAllByText("50%")).toHaveLength(2);
  expect(screen.getAllByText(/Reservado.*0,00/)).toHaveLength(2);
});

test("CF040: lista vazia não exibe NaN nem conclui com dinheiro reservado", () => {
  render(<GoalsCard goals={[{ ...list, targetValue: 0, currentValue: 30, items: [] }]} onNewGoal={vi.fn()} />);
  expect(screen.getByText("0%")).toBeTruthy();
  expect(screen.getByText("Lista vazia")).toBeTruthy();
});

test("CF040: atingir o orçamento não marca os itens pendentes como concluídos", () => {
  render(<GoalItem goal={{ ...list, currentValue: 200 }} onClick={vi.fn()} />);
  expect(screen.queryByText("Concluído")).toBeNull();
  expect(screen.getByText("50%")).toBeTruthy();
});

test("CF040: lista ausente não equivale a zero compras ou atraso", () => {
  render(<GoalItem goal={{ ...list, deadline: "2025-01-01", items: undefined }} onClick={vi.fn()} />);
  expect(screen.getByText("Lista indisponível")).toBeTruthy();
  expect(screen.queryByText("0%")).toBeNull();
  expect(screen.queryByText("Atrasado")).toBeNull();
});

test.each([[99.99, "99%"], [100, "100%"]])("CF040: conclusão consistente para %s de 100", (currentValue, expected) => {
  const goal = { ...list, useChecklist: false, currentValue, targetValue: 100 };
  render(<>
    <GoalItem goal={goal} onClick={vi.fn()} />
    <GoalsCard goals={[goal]} onNewGoal={vi.fn()} />
    <GoalsSummary totalCurrent={currentValue} totalTarget={100} progress={currentValue} />
  </>);
  expect(screen.getAllByText(expected)).toHaveLength(3);
  expect(Boolean(screen.queryByText("Concluído"))).toBe(currentValue === 100);
});
