import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { Sidebar } from "@/components/sidebar/sidebar";
import { SidebarTopbarMobile } from "@/components/sidebar/topbarMobile";
import { SidebarProvider } from "@/contexts/sidebarContext";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/contas",
}));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: null }) }));
vi.mock("@/contexts/modals/authModalContext", () => ({ useAuthModals: () => ({ openLogout: vi.fn() }) }));

function setup() {
  const desktop = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => desktop);
  const user = userEvent.setup();
  render(<SidebarProvider><Sidebar /><SidebarTopbarMobile /><button>Fundo</button></SidebarProvider>);
  const trigger = screen.getByRole("button", { name: "Abrir menu de navegação" });
  return { user, trigger, desktop };
}

describe("navegação móvel", () => {
  test("mantém o teclado no painel e devolve foco ao fechar por Escape ou botão", async () => {
    const { user, trigger } = setup();
    await user.click(trigger);
    const close = screen.getByRole("button", { name: "Fechar menu de navegação" });
    expect(document.activeElement).toBe(close);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Sair da Conta" }));
    await user.tab();
    expect(document.activeElement).toBe(close);
    await user.keyboard("{Escape}");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Fechar menu de navegação" }));
    expect(document.activeElement).toBe(trigger);
  });

  test("fecha antes de ir para Configurações", async () => {
    const { user, trigger } = setup();
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Configurações" }));
    expect(push).toHaveBeenCalledWith("/configuracoes");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  test("encerra o modo modal ao ampliar para desktop", async () => {
    const { user, trigger, desktop } = setup();
    await user.click(trigger);
    expect(screen.getByRole("dialog").getAttribute("aria-modal")).toBe("true");
    desktop.matches = true;
    act(() => { desktop.dispatchEvent(new Event("change")); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  test("identifica exclusivamente a página atual", () => {
    setup();
    expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Minhas Contas");
  });
});
