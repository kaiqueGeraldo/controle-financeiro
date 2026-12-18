import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { NewGoalModal } from "@/components/forms/newGoalModal";
import { NewAssetModal } from "@/components/forms/newAssetModal";
import { NewHabitModal } from "@/components/forms/newHabitModal";

vi.mock("@/contexts/goalsContext", () => ({ useGoalsContext: () => ({ goals: [] }) }));
vi.mock("@/contexts/habitsContext", () => ({ useHabitsContext: () => ({ habits: [] }) }));
vi.mock("@/contexts/investmentsContext", () => ({ useInvestmentsContext: () => ({ investments: [] }) }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({}) }));

async function switchOption(current: RegExp, next: RegExp, key = "{Enter}") {
  const user = userEvent.setup();
  const original = screen.getByRole("button", { name: current, pressed: true });
  const target = screen.getByRole("button", { name: next, pressed: false });
  expect(target.getAttribute("type")).toBe("button");
  target.focus();
  await user.keyboard(key);
  expect(target.getAttribute("aria-pressed")).toBe("true");
  expect(original.getAttribute("aria-pressed")).toBe("false");
}

test("CF039 meta expõe ícone, cor, formato e tipo selecionados", async () => {
  render(<NewGoalModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);
  await switchOption(/Ícone Alvo/, /Ícone Carro/);
  await switchOption(/Cor Verde esmeralda/, /Cor Azul/, " ");
  await switchOption(/Poupança/, /Aquisição/);
  await switchOption(/Dinheiro/, /Numérica/);
});

test("CF039 hábito expõe ícone, cor e frequência", async () => {
  render(<NewHabitModal isOpen onClose={vi.fn()} />);
  await switchOption(/Ícone Chama/, /Ícone Livro/, " ");
  await switchOption(/Cor Verde esmeralda/, /Cor Rosa/);
  await switchOption(/Todos os dias/, /Meta na Semana/);
});

test("CF039 investimento expõe tipo selecionado", async () => {
  render(<NewAssetModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);
  await switchOption(/Renda/, /Ações/);
});
