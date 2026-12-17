import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { PlanningFooter } from "@/components/screens/planning/planningFooter";

const user = vi.hoisted(() => ({ privacyMode: false }));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user }) }));

test("ativar privacidade durante a edição oculta os três totais e preserva o rascunho", async () => {
  const keyboard = userEvent.setup();
  const save = vi.fn();
  const footer = () => <PlanningFooter income={100} expenses={40} remaining={60} onUpdateIncome={save} />;
  const view = render(footer());
  screen.getByRole("button", { name: /Editar receita estimada/ }).focus();
  await keyboard.keyboard("{Enter}");
  const input = screen.getByRole("spinbutton");
  await keyboard.clear(input);
  await keyboard.type(input, "250");
  user.privacyMode = true;
  view.rerender(footer());
  expect(screen.queryByRole("spinbutton")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getAllByText("Valor oculto")).toHaveLength(3);
  for (const amount of screen.getAllByText(/R\$/)) {
    expect(amount.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(getComputedStyle(amount).visibility).toBe("hidden");
  }
  user.privacyMode = false;
  view.rerender(footer());
  expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe("250");
  await keyboard.click(screen.getByRole("button", { name: "Cancelar edição da receita" }));
  expect(save).not.toHaveBeenCalled();
});
