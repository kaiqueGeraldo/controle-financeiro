import { useUser } from "@/hooks/useUser";
import type { SavedCreation } from "@/services/creationIntent";
type Props = { busy: boolean; message: string; pending: SavedCreation | null; recover: () => void; retry: () => void };
export function CreationRecovery({ busy, message, pending, recover, retry }: Props) {
  const { user } = useUser();
  if (!message) return null;
  // A resposta também pode citar valores ou identificadores da operação.
  const hidden = user?.privacyMode !== false || (pending && pending.ownerId !== user?.id);
  const privateMessage = pending
    ? "Operação pendente. Consulte o recibo antes de repetir. Detalhes ocultos por privacidade."
    : "Não foi possível concluir a operação. Detalhes ocultos por privacidade.";
  return <div role="alert" className="space-y-2 text-sm">
    <p>{hidden ? privateMessage : message}</p>
    {pending && <>
      {!hidden && <p>Operação anterior: {pending.label ?? ("description" in pending.command ? pending.command.description : "Investimento")} · {pending.command.date} · {"description" in pending.command ? `Valor ${pending.command.amount}` : `Quantidade ${pending.command.quantity}, preço ${pending.command.price}, taxas ${pending.command.fees ?? 0}`}.</p>}
      <p>Fechar ou recarregar preserva esta intenção nesta aba. Perder o armazenamento exige conferir o histórico; a identidade perdida não pode ser recuperada automaticamente.</p>
      <button type="button" disabled={busy} onClick={recover} className="underline">Consultar recibo</button>
      <button type="button" disabled={busy} onClick={retry} className="block underline">Repetir a mesma intenção</button>
    </>}
  </div>;
}
