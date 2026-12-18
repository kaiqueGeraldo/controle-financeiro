import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { ToastProvider, useToast } from "@/contexts/toastContext";

function Trigger() {
  const toast = useToast();
  return <button onClick={() => {
    toast.info("Informação");
    toast.success("Concluído");
    toast.error("Não foi possível salvar a preferência.");
  }}>Notificar</button>;
}

test("somente o erro gera um alerta acessível, uma única vez", () => {
  render(<ToastProvider><Trigger /></ToastProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Notificar" }));
  expect(screen.getByRole("alert").textContent).toBe("Não foi possível salvar a preferência.");
  expect(screen.getAllByText("Não foi possível salvar a preferência.")).toHaveLength(1);
});
