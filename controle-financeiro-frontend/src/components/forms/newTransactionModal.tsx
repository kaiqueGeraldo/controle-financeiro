"use client";

import { Modal } from "@/components/ui/modal";
import { useUser } from "@/hooks/useUser";
import { useToast } from "@/contexts/toastContext";
import { transactionService } from "@/services/transactionService";
import { Account, Category, TransactionType } from "@/types";
import { useCreationIntent } from "@/hooks/useCreationIntent";
import { CreationRecovery } from "./creationRecovery";
import { formatCurrency } from "@/utils/format";
import { localDateString } from "@/utils/date";
import { ChevronDown, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface NewTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  accounts: Account[];
  categories: Category[];
  isLoadingData?: boolean;
  dataError?: Error | null;
  onReloadData?: () => Promise<void>;
  initialDate?: string;
}

const fieldLabel = "text-xs text-text-muted font-bold uppercase ml-1";
const accountSelect = "w-full bg-bg-base border border-border-divider rounded-xl py-3 pl-4 pr-10 text-text-main appearance-none focus:outline-none focus:border-emerald-500 cursor-pointer";

export function NewTransactionModal(props: NewTransactionModalProps) {
  const { user } = useUser();
  const [wasOpen, setWasOpen] = useState(props.isOpen);
  const [opening, setOpening] = useState(0);
  // Preservar a camada na saída, mas descartar a anterior se reabrir antes do fim.
  if (wasOpen !== props.isOpen) {
    setWasOpen(props.isOpen);
    if (props.isOpen) setOpening(opening + 1);
  }

  return <TransactionDialog key={`${user?.id}:${opening}`} {...props} />;
}

function TransactionDialog(props: NewTransactionModalProps) {
  const [isLoading, setIsLoading] = useState(false);
  return (
    <Modal isOpen={props.isOpen} preventClose={isLoading} onClose={props.onClose} title="Nova Transação">
      {props.isOpen && <TransactionForm {...props} isLoading={isLoading} setIsLoading={setIsLoading} />}
    </Modal>
  );
}

function TransactionForm({
  onClose,
  onSuccess,
  accounts: allAccounts,
  categories,
  isLoadingData = false,
  dataError,
  onReloadData,
  initialDate,
  isLoading,
  setIsLoading,
}: NewTransactionModalProps & { isLoading: boolean; setIsLoading: (value: boolean) => void }) {
  const [referenceMissing, setReferenceMissing] = useState(false);
  const submitting = useRef(false);
  const [type, setType] = useState<TransactionType>("EXPENSE");
  const toast = useToast();
  const { user } = useUser();
  const intent = useCreationIntent("TRANSACTION_CREATE");
  const send = (command: import("@/services/creationIntent").CreationCommand) => {
    if (!("description" in command)) throw new Error("Tipo de intenção inválido.");
    return transactionService.create(command);
  };
  const confirmed = () => {
    onClose(); onSuccess(); window.dispatchEvent(new Event("refreshExtract"));
  };

  const [formData, setFormData] = useState({
    description: "",
    amount: "",
    date: "",
    time: "",
    accountId: "",
    categoryId: "",
    isPaid: true,
    destinationAccountId: "",
    fee: "0.00",
  });

  useEffect(() => {
    const openedAt = new Date();
    setFormData((prev) => ({
      ...prev,
      date: initialDate || localDateString(openedAt),
      time: openedAt.toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    }));
  }, [initialDate]);

  const eligibleCategories = categories.filter(category => category.type === type);
  const categoryId = type !== "TRANSFER" && eligibleCategories.some(category => category.id === formData.categoryId)
    ? formData.categoryId : "";
  const changeType = (next: TransactionType) => {
    if (next === type) return;
    setType(next);
    setFormData(previous => ({ ...previous, categoryId: "" }));
  };

  const accounts = allAccounts.filter(account => !account.isArchived);
  const accountId = accounts.some(account => account.id === formData.accountId) ? formData.accountId : "";
  const destinationAccountId = accountId !== formData.destinationAccountId &&
    accounts.some(account => account.id === formData.destinationAccountId) ? formData.destinationAccountId : "";

  useEffect(() => {
    if (isLoadingData || dataError) return;
    if (categoryId === formData.categoryId && accountId === formData.accountId &&
        destinationAccountId === formData.destinationAccountId) return;
    setFormData(previous => (
      previous.categoryId === formData.categoryId && previous.accountId === formData.accountId &&
      previous.destinationAccountId === formData.destinationAccountId
        ? { ...previous, categoryId, accountId, destinationAccountId }
        : previous
    ));
  }, [isLoadingData, dataError, categoryId, formData.categoryId, accountId, destinationAccountId, formData.accountId, formData.destinationAccountId]);

  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (submitting.current || intent.pending || intent.blocked || intent.busy || isLoadingData || dataError) return;
    submitting.current = true;
    setIsLoading(true);
    setReferenceMissing(false);

    try {
      const success = await intent.start({
        description: formData.description,
        amount: formData.amount,
        date: formData.date,
        time: formData.time || null,
        type,
        accountId,
        categoryId,
        isPaid: formData.isPaid,
        ...(type === "TRANSFER" ? {destinationAccountId, fee: formData.fee} : {}),
      }, send);
      if (success === "confirmed") confirmed();
      if (success === "referenceMissing") {
        setReferenceMissing(true);
        void onReloadData?.();
      }
    } catch (error) {
      toast.error("Erro ao criar transação. Verifique se preencheu tudo.");
      console.error(error);
    } finally {
      submitting.current = false;
      setIsLoading(false);
    }
  };

  return (
      <form onSubmit={handleSubmit} className="space-y-4 mt-2">
        <CreationRecovery busy={intent.busy} message={intent.message} pending={intent.pending}
          recover={() => { void intent.recover().then(outcome => { if (outcome === "confirmed") confirmed(); }); }}
          retry={() => { void intent.retry(send).then(outcome => { if (outcome === "confirmed") confirmed(); }); }} />
        {referenceMissing && <p role="alert" className="text-sm text-amber-400">
          Transação não criada. Uma conta ou categoria ficou indisponível. Revise a seleção antes de salvar novamente.
        </p>}
        {intent.message && !intent.pending && !intent.blocked && !intent.busy && !isLoadingData && !dataError && onReloadData && (
          <button type="button" className="text-sm underline" onClick={() => void onReloadData()}>
            Atualizar contas e categorias
          </button>
        )}
        {isLoadingData && <p role="status">Atualizando contas e categorias…</p>}
        {dataError && <div role="alert" className="text-sm text-amber-400">
          <p>Não foi possível atualizar as contas e categorias.</p>
          <button type="button" onClick={() => void onReloadData?.()}>Tentar novamente</button>
        </div>}
        <fieldset disabled={isLoading || intent.busy || !!intent.pending || intent.blocked || isLoadingData || !!dataError} className="space-y-4">
        {/* TIPO (Receita / Despesa) */}
        <div className="grid grid-cols-3 gap-2 p-1 bg-bg-base rounded-xl border border-border-divider">
          <button
            type="button"
            aria-pressed={type === "EXPENSE"}
            onClick={() => changeType("EXPENSE")}
            className={`py-2 rounded-lg text-sm font-bold transition-all ${type === "EXPENSE" ? "bg-rose-500/10 text-rose-500 shadow-sm border border-rose-500/20" : "text-text-muted hover:text-text-main"}`}
          >
            Despesa
          </button>
          <button
            type="button"
            aria-pressed={type === "INCOME"}
            onClick={() => changeType("INCOME")}
            className={`py-2 rounded-lg text-sm font-bold transition-all ${type === "INCOME" ? "bg-emerald-500/10 text-emerald-500 shadow-sm border border-emerald-500/20" : "text-text-muted hover:text-text-main"}`}
          >
            Receita
          </button>
          <button type="button" aria-pressed={type === "TRANSFER"} onClick={()=>changeType("TRANSFER")} className={`py-2 rounded-lg text-sm font-bold ${type==="TRANSFER"?"text-emerald-500 bg-emerald-500/10":"text-text-muted"}`}>Transferência</button>
        </div>

        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!formData.isPaid} onChange={e=>setFormData({...formData,isPaid:!e.target.checked})}/>Registrar previsão (sem movimentar saldo)</label>
        {!formData.isPaid&&<p className="text-sm text-text-muted">A data é o vencimento previsto. Realize a baixa pelo extrato quando ocorrer o movimento bancário.</p>}

        {/* VALOR E DESCRIÇÃO OMITIDOS PARA BREVIDADE */}
        <div>
          <label className={fieldLabel}>
            Valor
          </label>
          <div className="relative mt-1">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted font-bold">
              R$
            </span>
            <input
              type="number"
              aria-label="Valor do lançamento"
              step="0.01"
              required
              placeholder="0,00"
              value={formData.amount}
              min="0.01"
              max="999999999999.99"
              onChange={(e) =>
                setFormData({ ...formData, amount: e.target.value })
              }
              className="w-full bg-bg-base border border-border-divider rounded-xl py-3 pl-10 pr-4 text-xl font-bold text-text-main focus:outline-none focus:border-emerald-500 transition-colors"
            />
          </div>
        </div>

        <div>
          <label className={fieldLabel}>
            Descrição
          </label>
          <input
            type="text"
            aria-label="Descrição do lançamento"
            required
            placeholder="Ex: Mercado, Salário..."
            value={formData.description}
            onChange={(e) =>
              setFormData({ ...formData, description: e.target.value })
            }
            className="w-full mt-1 bg-bg-base border border-border-divider rounded-xl py-3 px-4 text-text-main focus:outline-none focus:border-emerald-500 transition-colors"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={fieldLabel}>
              Data
            </label>
            <input
              type="date"
              aria-label="Data do lançamento"
              required
              value={formData.date}
              onChange={(e) =>
                setFormData({ ...formData, date: e.target.value })
              }
              className="w-full mt-1 bg-bg-base border border-border-divider rounded-xl py-3 px-4 text-text-main focus:outline-none focus:border-emerald-500 transition-colors"
            />
          </div>
          <div>
            <label className={fieldLabel}>
              Hora
            </label>
            <input
              type="time"
              aria-label="Horário informado (opcional)"
              value={formData.time}
              onChange={(e) =>
                setFormData({ ...formData, time: e.target.value })
              }
              className="w-full mt-1 bg-bg-base border border-border-divider rounded-xl py-3 px-4 text-text-main focus:outline-none focus:border-emerald-500 transition-colors"
            />
          </div>
        </div>

        <div className={type === "TRANSFER" ? "grid grid-cols-1" : "grid grid-cols-2 gap-4"}>
          {type !== "TRANSFER" && (
            <div>
              <label htmlFor="transaction-category" className={fieldLabel}>
                Categoria
              </label>
              <div className="relative mt-1">
                <select
                  required
                  id="transaction-category"
                  aria-label="Categoria do lançamento"
                  value={categoryId}
                  onChange={(e) =>
                    setFormData({ ...formData, categoryId: e.target.value })
                  }
                  className={accountSelect}
                >
                  <option
                    value=""
                    disabled
                    className="bg-bg-surface text-text-muted"
                  >
                    Selecione
                  </option>
                  {eligibleCategories.map((cat) => (
                    <option key={cat.id} value={cat.id} className="bg-bg-surface">
                      {cat.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="transaction-account" className={fieldLabel}>
              {type === "TRANSFER" ? "Conta de origem" : "Conta"}
            </label>
            <div className="relative mt-1">
              <select
                required
                id="transaction-account"
                aria-label={type === "TRANSFER" ? "Conta do lançamento (origem)" : "Conta do lançamento"}
                value={accountId}
                onChange={(e) =>
                  setFormData({ ...formData, accountId: e.target.value })
                }
                className={accountSelect}
              >
                <option
                  value=""
                  disabled
                  className="bg-bg-surface text-text-muted"
                >
                  Selecione
                </option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id} className="bg-bg-surface">
                    {acc.name}{user?.privacyMode === false && ` • ${formatCurrency(acc.balance)}`}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
            </div>
          </div>
        </div>

        {type === "TRANSFER" && (
          <>
            <div>
              <label htmlFor="transaction-destination" className={fieldLabel}>
                Conta destino
              </label>
              <div className="relative mt-1">
                <select
                  id="transaction-destination"
                  required
                  value={destinationAccountId}
                  onChange={(e) => setFormData({ ...formData, destinationAccountId: e.target.value })}
                  className={accountSelect}
                >
                  <option value="" disabled className="bg-bg-surface text-text-muted">Selecione</option>
                  {accounts.filter((account) => account.id !== accountId).map((account) => (
                    <option key={account.id} value={account.id} className="bg-bg-surface">
                      {account.name}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
              </div>
            </div>
            <div>
              <label htmlFor="transaction-fee" className={fieldLabel}>
                Taxa da transferência
              </label>
              <input
                id="transaction-fee"
                type="number"
                min="0"
                max="999999999999.99"
                step="0.01"
                required
                value={formData.fee}
                onChange={(e) => setFormData({ ...formData, fee: e.target.value })}
                className="w-full mt-1 bg-bg-base border border-border-divider rounded-xl py-3 px-4 text-text-main focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </div>
          </>
        )}

        <button
          type="submit"
          disabled={isLoading || intent.busy || !!intent.pending || intent.blocked}
          className="w-full mt-4 bg-emerald-500 hover:bg-emerald-400 text-white font-bold py-3.5 rounded-xl transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {isLoading ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            "Salvar Transação"
          )}
        </button>
        </fieldset>
      </form>
  );
}
