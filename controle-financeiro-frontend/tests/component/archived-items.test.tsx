import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ArchivedItems } from "@/components/screens/configuracoes/archivedItems";
import { ArchiveLink } from "@/components/screens/configuracoes/archiveLink";

const archived = { id: "old", name: "Histórica", balance: 1234.56, isArchived: true };
const card = { id: "credit", name: "Principal", last4Digits: "4567", currentInvoiceValue: 987.65, archived: true };
function api() {
  const fetcher = vi.fn(async (url: string, options: RequestInit) => {
    if (options.method === "PATCH") return new Response(null, { status: 204 });
    if (url === "/api/accounts/position") return Response.json({ accounts: [archived, { name: "Ativa" }] });
    if (url === "/api/cards") return Response.json([card, { name: "Ativo" }]);
    throw new Error("Consulta inesperada");
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
afterEach(() => window.history.replaceState(null, "", "/"));

test("carrega sob demanda e reativa pelo teclado sem expor valores ou itens ativos", async () => {
  const user = userEvent.setup();
  const requests = api();
  render(<ArchivedItems />);
  expect(requests).not.toHaveBeenCalled();
  await user.tab();
  await user.keyboard("{Enter}");
  const account = await screen.findByRole("button", { name: "Reativar Histórica" });
  const credit = await screen.findByRole("button", { name: /Reativar Principal.*4567/ });
  expect(requests).toHaveBeenCalledTimes(2);
  expect(document.body.textContent).not.toMatch(/Ativa|Ativo|1.234|987|R\$/);
  await user.tab();
  expect(document.activeElement).toBe(account);
  await user.keyboard(" ");
  await screen.findByText("Conta reativada.");
  expect(screen.queryByText("Histórica")).toBeNull();
  await user.click(credit);
  await screen.findByText("Cartão reativado.");
  expect(screen.getByText("Nenhum cartão arquivado.")).toBeTruthy();
  expect(requests.mock.calls.slice(2).map(([url, options]) => [url, options.method, options.body])).toEqual([
    ["/api/accounts/old/archive", "PATCH", '{"archived":false}'],
    ["/api/cards/credit/archive", "PATCH", '{"archived":false}'],
  ]);
});

test("atalho abre a seção e falha de uma lista não bloqueia a outra", async () => {
  const requests = api().mockRejectedValueOnce(new Error("offline"));
  window.history.replaceState(null, "", "/configuracoes#arquivados");
  render(<><ArchiveLink /><ArchivedItems /></>);
  expect(screen.getByRole("link").getAttribute("href")).toBe("/configuracoes#arquivados");
  const retry = await screen.findByRole("button", { name: "Tentar novamente" });
  expect(screen.getByRole("button", { name: /Reativar Principal/ })).toBeTruthy();
  fireEvent.click(retry);
  await screen.findByText("Histórica");
  expect(requests).toHaveBeenCalledTimes(3);
});

test("resposta perdida relê a lista sem repetir a reativação", async () => {
  const requests = api();
  render(<ArchivedItems />);
  fireEvent.click(screen.getByText("Itens arquivados"));
  const restore = await screen.findByRole("button", { name: "Reativar Histórica" });
  requests.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(Response.json({ accounts: [] }));
  fireEvent.click(restore);
  fireEvent.click(restore);
  await screen.findByText(/Não foi possível confirmar/);
  await waitFor(() => expect(screen.getByText("Nenhuma conta arquivada.")).toBeTruthy());
  expect(requests.mock.calls.filter(([, opts]) => opts.method === "PATCH")).toHaveLength(1);
});

test("recolher e reabrir durante a reativação mantém o bloqueio e o feedback", async () => {
  const requests = api();
  render(<ArchivedItems />);
  const trigger = screen.getByText("Itens arquivados");
  fireEvent.click(trigger);
  const button = await screen.findByRole("button", { name: "Reativar Histórica" });
  let finish!: (response: Response) => void;
  requests.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
  fireEvent.click(button);
  fireEvent.click(trigger);
  fireEvent.click(trigger);
  expect(screen.getByRole("button", { name: "Reativar Histórica" }).hasAttribute("disabled")).toBe(true);
  expect(requests).toHaveBeenCalledTimes(3);
  finish(new Response(null, { status: 204 }));
  await screen.findByText("Conta reativada.");
});

test("recolher impede interação durante a saída e reabrir reutiliza os dados", async () => {
  const requests = api();
  render(<ArchivedItems />);
  const trigger = screen.getByRole("button", { name: "Itens arquivados" });
  const panel = document.getElementById("arquivo-listas")!;
  expect(panel.hasAttribute("inert")).toBe(true);
  fireEvent.click(trigger);
  const button = await screen.findByRole("button", { name: "Reativar Histórica" });
  expect(panel.hasAttribute("inert")).toBe(false);
  fireEvent.click(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(panel.hasAttribute("inert")).toBe(true);
  expect(screen.queryByRole("button", { name: "Reativar Histórica" })).toBeNull();
  fireEvent.click(trigger);
  expect(screen.getByRole("button", { name: "Reativar Histórica" })).toBe(button);
  expect(requests).toHaveBeenCalledTimes(2);
});
