import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { NewTransactionModal } from "@/components/forms/newTransactionModal";

const owner = vi.hoisted(() => ({ id: "owner", privacyMode: true }));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: owner }) }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({ error: vi.fn() }) }));

test("privacidade remove o saldo do texto da opção sem perder a conta escolhida", () => {
  const form = () => <NewTransactionModal isOpen onClose={vi.fn()} onSuccess={vi.fn()}
    categories={[]} accounts={[{ id: "account", name: "Carteira", type: "CASH", balance: 123.45, color: "#000", isArchived: false }]} />;
  const view = render(form());
  const select = screen.getByLabelText("Conta do lançamento") as HTMLSelectElement;
  fireEvent.change(select, { target: { value: "account" } });
  expect(select.selectedOptions[0].text).toBe("Carteira");
  owner.privacyMode = false;
  view.rerender(form());
  expect(select.selectedOptions[0].text).toContain("123,45");
  owner.privacyMode = true;
  view.rerender(form());
  expect(select.value).toBe("account");
  expect(screen.getByRole("option", { name: "Carteira" }).textContent).toBe("Carteira");
});
