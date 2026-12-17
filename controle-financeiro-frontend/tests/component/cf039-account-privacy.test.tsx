import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { AccountCard } from "@/components/screens/accounts/accountCard";

const state = vi.hoisted(() => ({ privacyMode: false }));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: state }) }));

// Keep the real menu trigger. Portal positioning and Escape run in Chromium.
vi.mock("@/components/ui/dropdown-menu", async importOriginal => ({
  ...await importOriginal<typeof import("@/components/ui/dropdown-menu")>(),
  DropdownMenuContent: () => null,
}));

function mountAccount() {
  const onClick = vi.fn();
  const view = (hidden: boolean) => {
    state.privacyMode = hidden;
    return <AccountCard account={{ id: "A", name: "TesteCF", balance: 87654.32,
      color: "#333333", type: "CHECKING", isArchived: false }}
      isHidden={hidden} onClick={onClick} onEdit={vi.fn()} onDelete={vi.fn()} />;
  };
  const result = render(view(false));
  return { onClick, hide: () => result.rerender(view(true)) };
}

test.each(["{Enter}", " "])("menu da conta por %s expande sem abrir o extrato", async key => {
  const user = userEvent.setup();
  const { onClick } = mountAccount();
  const details = screen.getByRole("button", { name: /Ver extrato/ });
  const options = screen.getByRole("button", { name: /Opções da conta/ });
  await user.tab();
  expect(document.activeElement).toBe(details);
  await user.tab();
  expect(document.activeElement).toBe(options);
  await user.keyboard(key);
  expect(onClick).not.toHaveBeenCalled();
  expect(options.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(options);
  await user.tab({ shift: true });
  await user.keyboard(key);
  expect(onClick).toHaveBeenCalledOnce();
});

test("ocultar saldo remove controles interativos e protege a sentinela", async () => {
  const user = userEvent.setup();
  const { hide, onClick } = mountAccount();
  const sentinel = screen.getByText(/87\.654,32/);
  expect(getComputedStyle(sentinel).visibility).toBe("visible");
  hide();
  expect(sentinel.closest('[aria-hidden="true"]')).not.toBeNull();
  expect(getComputedStyle(sentinel).visibility).toBe("hidden");
  expect(screen.queryByRole("button")).toBeNull();
  expect(document.querySelector("[tabindex]")).toBeNull();
  await user.tab();
  await user.keyboard("{Enter}");
  expect(onClick).not.toHaveBeenCalled();
});
