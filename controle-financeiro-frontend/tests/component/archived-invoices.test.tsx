import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { ArchivedInvoices } from "@/components/screens/cards/archivedInvoices";
import type { CreditCard } from "@/services/cardService";

const session = vi.hoisted(() => ({ privacyMode: false }));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: session }) }));
const card: CreditCard = {
  id: "archived", name: "Antigo", last4Digits: "1234", archived: true,
  brand: "VISA", color: "#123456", closingDay: 5, dueDay: 15, limit: 200, currentInvoiceValue: 12.34
};

test("faturas arquivadas recuperam foco, preservam identidade e respeitam privacidade", async () => {
  const user = userEvent.setup();
  const onSelect = vi.fn();
  const view = () => <ArchivedInvoices cards={[card]} onSelect={onSelect} privacyMode={session.privacyMode} />;
  const { rerender } = render(view());
  const toggle = screen.getByRole("button", { name: /Consultar ou pagar/ });
  const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
  expect(panel.hasAttribute("inert")).toBe(true);
  await user.click(toggle);
  expect(panel.hasAttribute("inert")).toBe(false);
  const row = screen.getByRole("button", { name: /Antigo/ });
  await user.click(row);
  expect(onSelect).toHaveBeenCalledWith(card);
  await user.keyboard("{Escape}");
  expect(document.activeElement).toBe(toggle);
  expect(panel.getAttribute("aria-hidden")).toBe("true");
  session.privacyMode = true;
  rerender(view());
  await user.click(toggle);
  expect(row.hasAttribute("disabled")).toBe(true);
  expect(screen.getByText(/12,34/).closest('[aria-hidden="true"]')).toBeTruthy();
  await user.click(row);
  expect(onSelect).toHaveBeenCalledTimes(1);
});
