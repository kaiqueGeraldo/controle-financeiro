import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test, vi } from "vitest";
import { PlanningDetails } from "@/components/screens/planning/planningDetails";
import { PlanningItem } from "@/components/screens/planning/planningItem";
import type { PlanItem } from "@/types";

// jsdom não executa a transição de saída do layout compartilhado.
vi.mock("framer-motion", async importOriginal => ({
  ...await importOriginal<typeof import("framer-motion")>(),
  AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
}));

const account = vi.hoisted(() => ({ privacyMode: false }));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: account }) }));

const item: PlanItem = {
  id: "item", description: "Energia", amount: 25, dueDate: "2027-01-30",
  categoryId: "category", status: "SAVED",
};

function setup(save: () => Promise<void> = async () => {}) {
  const remove = vi.fn();
  const change = vi.fn();
  function Scenario() {
    const [open, setOpen] = useState(false);
    return <>
      <PlanningItem item={item} onClick={() => setOpen(true)} onDelete={remove} onStatusChange={change} />
      <PlanningDetails isOpen={open} item={item} onClose={() => setOpen(false)}
        categories={[]} onDelete={remove} onUpdate={save} />
    </>;
  }
  render(<Scenario />);
  const trigger = screen.getByRole("button", { name: "Ver detalhes de Energia" });
  return { trigger, change, remove, user: userEvent.setup() };
}

test.each(["{Enter}", " "])("CF039 abre com %s, contém foco e devolve ao acionador", async key => {
  const { trigger, user, change, remove } = setup();
  await user.tab();
  expect(document.activeElement).toBe(trigger);
  await user.keyboard(key);
  const dialog = await screen.findByRole("dialog", { name: "Detalhes de Energia" });
  const close = screen.getByRole("button", { name: "Fechar detalhes" });
  expect(document.activeElement).toBe(close);
  await user.tab({ shift: true });
  expect(dialog.contains(document.activeElement)).toBe(true);
  await user.tab();
  expect(document.activeElement).toBe(close);
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(document.activeElement).toBe(trigger);
  expect(change).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});

test("CF039 Escape cancela edição antes de fechar os detalhes", async () => {
  const { user, trigger } = setup();
  await user.click(trigger);
  await user.click(screen.getByRole("button", { name: "Editar" }));
  await user.keyboard("{Escape}");
  expect(screen.queryByLabelText("Descrição")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Editar" }));
});

test("CF039 bloqueia fechamento durante envio", async () => {
  let finish!: () => void;
  const { user, trigger } = setup(() => new Promise(resolve => { finish = resolve; }));
  await user.click(trigger);
  await user.click(screen.getByRole("button", { name: "Editar" }));
  await user.click(screen.getByRole("button", { name: "Salvar" }));
  await user.keyboard("{Escape}");
  expect(screen.getByRole("button", { name: "Salvando" })).toBeDefined();
  finish();
  await screen.findByRole("button", { name: "Editar" });
});

test("CF039 status e exclusão são independentes dos detalhes", async () => {
  const { user, change, remove } = setup();
  await user.click(screen.getByRole("button", { name: /situação de Energia/ }));
  await user.click(screen.getByRole("button", { name: "Excluir item Energia" }));
  expect(change).toHaveBeenCalledWith(item);
  expect(remove).toHaveBeenCalledWith(item.id);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("CF039 privacidade desabilita detalhes e ações", async () => {
  account.privacyMode = true;
  try {
    setup();
    for (const button of screen.getAllByRole("button")) expect(button.matches(":disabled")).toBe(true);
  } finally {
    account.privacyMode = false;
  }
});
