import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { NewGoalModal } from "@/components/forms/newGoalModal";
import { NewAssetModal } from "@/components/forms/newAssetModal";
import { NewHabitModal } from "@/components/forms/newHabitModal";
import HabitsScreen from "@/screens/private/habits/habitsScreen";

vi.mock("@/contexts/goalsContext", () => ({ useGoalsContext: () => ({ goals: [] }) }));
vi.mock("@/contexts/habitsContext", () => ({ useHabitsContext: () => ({ habits: [] }) }));
vi.mock("@/contexts/investmentsContext", () => ({ useInvestmentsContext: () => ({ investments: [] }) }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({}) }));
vi.mock("@/contexts/modals/habitModalContext", () => ({ useHabitModals: () => ({}) }));
vi.mock("@/hooks/useGoals", () => ({ useGoals: () => ({}) }));
vi.mock("@/hooks/useSidebar", () => ({ useSidebar: () => ({}) }));
vi.mock("@/hooks/useHabits", () => ({ useHabits: () => ({ habits: [{ id: "1" }, { id: "2" }] }) }));
vi.mock("@/components/screens/habits/habitItem", () => ({ HabitItem: () => null }));
vi.mock("@/components/screens/habits/habitDetails", () => ({ HabitDetails: () => null }));
vi.mock("@/components/forms/reorderModal", () => ({
  ReorderModal: ({ isOpen }: { isOpen: boolean }) => isOpen ? <div role="dialog" /> : null,
}));

async function checkLabels(...names: string[]) {
  const user = userEvent.setup();
  for (const name of names) {
    const field = screen.getByLabelText(name);
    await user.click(screen.getByText(name, { selector: "label" }));
    expect(document.activeElement).toBe(field);
  }
}

it("associa os campos de meta inclusive ao alternar o formato", async () => {
  render(<NewGoalModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);
  await checkLabels("Título da Meta", "Objetivo Final", "Data Limite", "Categoria");
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /Aquisição/ }));
  expect(screen.queryByLabelText("Objetivo Final")).toBeNull();
  await user.click(screen.getByRole("button", { name: /Numérica/ }));
  await checkLabels("Objetivo Final");
});

it("associa código, nome e vínculo do ativo", async () => {
  render(<NewAssetModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);
  await checkLabels("Código", "Nome do Ativo", "Vincular à Meta (Opcional)");
});

it("associa os campos do hábito inclusive frequência semanal", async () => {
  render(<NewHabitModal isOpen onClose={vi.fn()} />);
  await checkLabels("Nome do Hábito", "Descrição / Regra (Opcional)", "Vincular à Meta (Opcional)");
  await userEvent.setup().click(screen.getByRole("button", { name: "Meta na Semana" }));
  await checkLabels("Quantas vezes na semana?");
});

it("mantém Organizar acessível mesmo com o texto oculto no celular", async () => {
  render(<HabitsScreen />);
  screen.getByText("Organizar").hidden = true;
  await userEvent.setup().click(screen.getByRole("button", { name: "Organizar" }));
  expect(screen.getByRole("dialog")).toBeTruthy();
});
