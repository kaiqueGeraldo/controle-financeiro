import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { NewTransactionModal } from "@/components/forms/newTransactionModal";

vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { id: "synthetic" } }) }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({ error: vi.fn() }) }));

function open() {
  render(<NewTransactionModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} accounts={[]} categories={[]} />);
  return userEvent.setup();
}

test("o teclado identifica e troca o tipo de lançamento", async () => {
  const user = open();
  const current = () => screen.getByRole("button", { pressed: true }).textContent;
  expect(current()).toBe("Despesa");
  screen.getByRole("button", { name: "Receita" }).focus();
  await user.keyboard("{Enter}");
  expect(current()).toBe("Receita");
  await user.tab();
  await user.keyboard(" ");
  expect(current()).toBe("Transferência");
});

test("transferência remove o rótulo e o campo de categoria e indica a origem", async () => {
  const user = open();
  await user.click(screen.getByRole("button", { name: "Transferência" }));
  expect(screen.queryByText("Categoria")).toBeNull();
  expect(screen.queryByRole("combobox", { name: "Categoria do lançamento" })).toBeNull();
  expect(screen.getByText("Conta de origem")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Despesa" }));
  expect(screen.getByRole("combobox", { name: "Categoria do lançamento" })).toBeTruthy();
});
