import { fireEvent, render } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { TransactionModalProvider, useTransactionModals, useTransactionModalState } from "@/contexts/modals/transactionModalContext";
import { ToastProvider, useToast } from "@/contexts/toastContext";

test("abrir e fechar o lançamento e emitir aviso não redesenham a tela de origem", () => {
  const rendered = vi.fn();
  function Screen() {
    const { openNewTransaction } = useTransactionModals();
    const toast = useToast();
    rendered();
    return <button onClick={() => { openNewTransaction(); toast.info("Teste"); }}>Abrir</button>;
  }
  function Manager() {
    const { isNewTransactionOpen, closeNewTransaction } = useTransactionModalState();
    return isNewTransactionOpen ? <button onClick={closeNewTransaction}>Fechar</button> : null;
  }
  const view = render(<ToastProvider><TransactionModalProvider><Screen /><Manager /></TransactionModalProvider></ToastProvider>);
  const before = rendered.mock.calls.length;
  fireEvent.click(view.getByText("Abrir"));
  fireEvent.click(view.getByText("Fechar"));
  expect(view.queryByText("Fechar")).toBeNull();
  expect(rendered).toHaveBeenCalledTimes(before);
});
