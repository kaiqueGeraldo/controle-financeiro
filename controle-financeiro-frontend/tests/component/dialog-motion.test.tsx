import { render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { Modal } from "@/components/ui/modal";
import { InvoiceDetails } from "@/components/screens/cards/invoiceDetails";

const preference = vi.hoisted(() => vi.fn(() => false));
vi.mock("framer-motion", async importOriginal => ({
  ...await importOriginal<typeof import("framer-motion")>(),
  useReducedMotion: preference,
}));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: { privacyMode: false } }) }));

test("a saída mantém a fatura inerte até desmontar mesmo quando a seleção já foi limpa", async () => {
  const card = { id: "a", name: "Teste", last4Digits: "0000", limit: 1000, closingDay: 20,
    dueDay: 28, color: "#111", brand: "VISA" as const, currentInvoiceValue: 100 };
  const props = {
    onClose: vi.fn(), invoiceData: null, isLoadingInvoice: false, viewDateFormatted: "setembro de 2026",
    onChangeMonth: vi.fn(), onPay: vi.fn(), onDelete: vi.fn(), onUpdateLimit: vi.fn(),
  };
  const view = render(<InvoiceDetails {...props} isOpen card={card} />);
  const dialog = screen.getByRole("dialog");
  await waitFor(() => expect(dialog.parentElement?.style.opacity).toBe("1"));
  view.rerender(<InvoiceDetails {...props} isOpen={false} card={undefined} />);
  expect(dialog.closest("[inert]")).not.toBeNull();
  await waitFor(() => expect(dialog.isConnected).toBe(false));
});

test("reduzir movimento mostra imediatamente o modal comum sem deslocamento", async () => {
  preference.mockReturnValue(true);
  const props = { onClose: vi.fn(), title: "Exemplo" };
  const view = render(<Modal {...props} isOpen>Teste</Modal>);
  const dialog = screen.getByRole("dialog");
  expect(dialog.style.transform).toBe("");
  expect(dialog.parentElement?.style.opacity).toBe("");
  expect(dialog.contains(document.activeElement)).toBe(true);
  view.rerender(<Modal {...props} isOpen={false}>Teste</Modal>);
  await waitFor(() => expect(dialog.isConnected).toBe(false));
});
