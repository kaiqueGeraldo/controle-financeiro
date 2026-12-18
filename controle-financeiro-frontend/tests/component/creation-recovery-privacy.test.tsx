import { act, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { CreationRecovery } from "@/components/forms/creationRecovery";
import { useCreationIntent } from "@/hooks/useCreationIntent";
import { ApiError } from "@/services/api";
import type { SavedCreation } from "@/services/creationIntent";

const user = vi.hoisted(() => ({ id: "owner", privacyMode: true }));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user }) }));

const common = { operationId: "9f706267-e837-4cec-93f8-1fe118366083", date: "2026-11-19", accountId: "a" };
const transaction: SavedCreation = {
  version: 1, ownerId: user.id, kind: "TRANSACTION_CREATE",
  command: { ...common, description: "Descrição privada", amount: "765.43", type: "EXPENSE", categoryId: "c", isPaid: true },
};
const investment: SavedCreation = {
  version: 1, ownerId: user.id, kind: "INVESTMENT_OPERATION", label: "Ativo privado",
  command: { ...common, investmentId: "b", type: "BUY", quantity: 128, price: 456.79, fees: 8.96 },
};

beforeEach(() => {
  sessionStorage.clear();
  user.privacyMode = true;
});

test.each([transaction, investment])("privacidade remove o conteúdo salvo e mensagens de $kind do DOM", pending => {
  const props = { busy: false, message: "Erro com dados privados", pending, recover: vi.fn(), retry: vi.fn() };
  const view = render(<CreationRecovery {...props} />);
  const sensitive = /Descrição privada|Ativo privado|dados privados|2026-11-19|765\.43|128|456\.79|8\.96/;
  expect(view.container.innerHTML).not.toMatch(sensitive);
  screen.getByRole("button", { name: "Consultar recibo" }).click();
  expect(props.recover).toHaveBeenCalledOnce();
  expect(props.retry).not.toHaveBeenCalled();
  user.privacyMode = false;
  view.rerender(<CreationRecovery {...props} />);
  expect(view.container.textContent).toContain(common.date);
  expect(view.container.textContent).toContain(pending.label ?? "Descrição privada");
  user.privacyMode = true;
  view.rerender(<CreationRecovery {...props} />);
  expect(view.container.innerHTML).not.toMatch(sensitive);
});

test("404 sem código conclusivo mantém a intenção no envio, consulta e repetição", async () => {
  const send = vi.fn().mockRejectedValue(new ApiError("Não encontrado", 404));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ message: "Não encontrado" }, { status: 404 })));
  const { result } = renderHook(() => useCreationIntent("TRANSACTION_CREATE"));
  await act(async () => { await result.current.start(transaction.command, send); });
  const pending = result.current.pending;
  expect(pending).toBeTruthy();
  await act(async () => { await result.current.recover(); });
  expect(result.current.pending).toEqual(pending);
  await act(async () => { await result.current.retry(send); });
  expect(result.current.pending).toEqual(pending);
  expect(send.mock.calls[1][0]).toEqual(send.mock.calls[0][0]);
  expect(JSON.parse(sessionStorage.getItem("cf-creation:v1:owner:TRANSACTION_CREATE")!)).toEqual(pending);
});
