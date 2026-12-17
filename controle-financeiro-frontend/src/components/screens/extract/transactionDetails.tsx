import { transactionPresentation } from "./transactionPresentation";
import { compactWallTime, informedTime } from "@/services/temporal";
import { Account, Category, Transaction, CreateTransactionDTO } from "@/types";
import { formatCalendarDate } from "@/utils/date";
import { formatCurrency } from "@/utils/format";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { useUser } from "@/hooks/useUser";
import { PrivacyBlur } from "@/components/ui/privacyBlur";
import { DialogLayer, dialogPanel } from "@/components/ui/dialogMotion";
import { AnimatePresence, motion } from "framer-motion";
import {
  Calendar,
  Clock,
  Loader2,
  Lock,
  Save,
  Tag,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import React, { useEffect, useState } from "react";

interface TransactionDetailsProps {
  transaction: Transaction | undefined;
  categories: Category[];
  accounts: Account[];
  isOpen: boolean;
  onClose: () => void;
  onUpdate: (id: string, data: Partial<CreateTransactionDTO>) => Promise<void>;
  onDelete: (id: string) => void;
  onCommand?: (kind: import("@/components/forms/transactionCommandModal").TransactionCommandKind) => void;
}

function transactionForm(transaction: Transaction) {
  return {
    description: transaction.description,
    amount: Number(transaction.amount),
    categoryId: transaction.categoryId || transaction.category?.id || "",
    accountId: transaction.accountId || transaction.account?.id || "",
    date: transaction.date,
    time: informedTime(transaction) ?? "",
    type: transaction.type,
    isPaid: transaction.isPaid,
  };
}

export function TransactionDetails({
  transaction,
  categories,
  accounts,
  isOpen,
  onClose,
  onUpdate,
  onDelete,
  onCommand,
}: TransactionDetailsProps) {
  const { user } = useUser();
  const privateMode = !!user?.privacyMode;
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [timeChanged, setTimeChanged] = useState(false);
  const closeDetails = () => {
    if (isSaving) return;
    if (isEditing && transaction) {
      setFormData(transactionForm(transaction));
      setTimeChanged(false);
      setIsEditing(false);
      return;
    }
    onClose();
  };
  const dialogRef = useDialogFocus<HTMLFormElement>(isOpen && !!transaction, closeDetails);
  const [formData, setFormData] = useState<Omit<CreateTransactionDTO, "amount" | "time"> & { amount: string | number; time: string }>({ description: "", amount: "", date: "", time: "", type: "EXPENSE", accountId: "", categoryId: "", isPaid: false });

  useEffect(() => {
    if (transaction && isOpen) {
      setFormData(transactionForm(transaction));
      setTimeChanged(false);
      setIsEditing(false);
    }
  }, [transaction, isOpen]);

  const categoriaDisplay =
    categories.find((c) => c.id === formData.categoryId)?.name ||
    transaction?.categoryName ||
    transaction?.category?.name ||
    "Sem Categoria";

  const contaDisplay =
    accounts.find((a) => a.id === formData.accountId)?.name ||
    transaction?.accountName ||
    transaction?.account?.name ||
    "Conta Desconhecida";

  const handleSave = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!transaction || !isEditing || privateMode || isSaving) return;
    setIsSaving(true);
    try {
      const { time, ...fields } = formData;
      await onUpdate(transaction.id, { ...fields, amount: Number(fields.amount), ...(timeChanged ? { time: time || null } : {}) });
      setTimeChanged(false);
      setIsEditing(false);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const presentation = transaction && transactionPresentation(transaction);
  const cash = presentation?.cash;
  const forecastLabel = transaction?.status === "PENDING" || transaction?.status === "PARTIALLY_SETTLED" ||
    transaction?.status === "FULFILLED" || transaction?.status === "CANCELLED" ? presentation?.label : null;
  const incoming = cash != null && cash > 0;
  const isSystemManaged = transaction?.isSystemManaged === true;
  const isForecast = transaction?.status === "PENDING" || transaction?.status === "PARTIALLY_SETTLED";
  const canEdit = !isSystemManaged && !transaction?.operationId && !transaction?.reversedAmount && (transaction?.status === "PENDING" || transaction?.status === "SETTLED" || !transaction?.status);
  const canReverse = !isSystemManaged && !transaction?.operationId && transaction?.status === "SETTLED" && transaction?.origin !== "ACCOUNT_OPENING" && Number(transaction?.remainingAmount ?? transaction?.amount) > 0;

  return (
    <AnimatePresence>
      {isOpen && transaction && (
        <DialogLayer className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={closeDetails}
            className="absolute inset-0 bg-bg-base/80 cursor-pointer"
          />

          <motion.form
            variants={dialogPanel}
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Detalhes de ${transaction.description}`}
            tabIndex={-1}
            onSubmit={handleSave}
            className="w-full max-w-lg bg-bg-surface border border-border-divider rounded-3xl overflow-hidden shadow-2xl relative z-10 flex flex-col max-h-[90vh]"
          >
            <div className="p-6 border-b border-border-divider relative bg-bg-surface">
              <button
                type="button"
                onClick={closeDetails}
                aria-label={isEditing ? "Cancelar edição do lançamento" : "Fechar detalhes do lançamento"}
                data-dialog-close
                disabled={isSaving}
                className="absolute top-4 right-4 p-2 bg-black/20 hover:bg-black/40 rounded-full text-text-main transition cursor-pointer z-20"
              >
                <X size={20} />
              </button>

              <div className="flex gap-5">
                <div
                  className={`w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 ${!cash ? "bg-bg-base text-text-muted" : incoming ? "bg-emerald-500/10 text-emerald-500" : "bg-rose-500/10 text-rose-500"}`}
                >
                  {!cash ? "—" : incoming ? "+" : "-"}
                </div>

                <div className="flex-1 pt-1">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-text-muted text-xs uppercase font-bold tracking-wider">
                      {forecastLabel ?? (cash == null ? "Caixa indisponível" : cash === 0 ? "Sem efeito no caixa" : incoming ? "Entrada" : "Saída")}
                    </p>
                    {isSystemManaged && (
                      <span className="flex items-center gap-1 text-[9px] bg-blue-500/10 text-blue-400 border border-blue-500/20 px-1.5 py-0.5 rounded uppercase font-bold tracking-wider">
                        <Lock size={10} /> Automático
                      </span>
                    )}
                  </div>

                  {isEditing && !isSystemManaged ? (
                    <input
                      value={formData.description}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          description: e.target.value,
                        })
                      }
                      className="bg-bg-base border border-border-divider text-text-main text-xl font-bold rounded-lg px-2 py-1 w-full focus:outline-none focus:border-emerald-500"
                      autoFocus
                      required
                    />
                  ) : (
                    <h3
                      className="text-2xl font-bold text-text-main leading-tight"
                    >
                      {transaction.description}
                    </h3>
                  )}
                </div>
              </div>

              <div className="mt-6">
                <p className="text-text-muted text-xs uppercase font-bold mb-1">
                  {isEditing ? "Valor" : forecastLabel ? "Valor original" : presentation?.secondary ? "Valor bruto" : "Valor"}
                </p>
                {isEditing && !isSystemManaged && !privateMode ? (
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted font-bold">
                      R$
                    </span>
                    <input
                      type="number"
                      value={formData.amount}
                      min="0"
                      step="0.01"
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          amount: e.target.value,
                        })
                      }
                      className="bg-bg-base border border-border-divider text-text-main text-3xl font-bold rounded-lg pl-10 pr-2 py-1 w-full focus:outline-none focus:border-emerald-500"
                      required
                    />
                  </div>
                ) : (
                  <p
                    className={`text-3xl sm:text-4xl [overflow-wrap:anywhere] font-bold ${incoming ? "text-emerald-500" : "text-text-main"}`}
                  >
                    <PrivacyBlur>{formatCurrency(
                      Number(formData.amount || transaction.amount),
                    )}</PrivacyBlur>
                  </p>
                )}
                {!isEditing && !forecastLabel && cash != null && presentation?.secondary && (
                  <PrivacyBlur className="text-sm text-text-muted">Líquido em caixa: {presentation.amount}</PrivacyBlur>
                )}
                {!isEditing && transaction.status === "PARTIALLY_SETTLED" && (
                  <PrivacyBlur className="text-sm text-text-muted">{presentation?.amount}</PrivacyBlur>
                )}
              </div>
            </div>

            <div
              className="p-6 space-y-4 overflow-y-auto custom-scroll flex-1 bg-bg-base/50"
            >
              {transaction.dueDate&&<p className="text-sm">Vencimento previsto: {formatCalendarDate(transaction.dueDate)}</p>}
              {transaction.reason&&<p className="text-sm break-words">Motivo: {transaction.reason}</p>}
              <div className="flex gap-4">
                <div className="flex-1 flex items-center justify-between p-3 bg-bg-surface rounded-xl border border-border-divider transition-colors hover:border-border-divider">
                  <div className="flex items-center gap-3 text-text-muted">
                    <Calendar size={18} />
                    <span className="text-sm font-medium">Data</span>
                  </div>
                  {isEditing ? (
                    <input
                      type="date"
                      value={formData.date}
                      onChange={(e) =>
                        setFormData({ ...formData, date: e.target.value })
                      }
                      className="bg-bg-base border border-border-divider text-text-main rounded px-2 py-1 text-sm cursor-pointer w-28"
                      required
                    />
                  ) : (
                    <span className="text-text-main font-bold text-sm">
                      {formatCalendarDate(formData.date)}
                    </span>
                  )}
                </div>
                <div className="flex-1 flex items-center justify-between p-3 bg-bg-surface rounded-xl border border-border-divider transition-colors hover:border-border-divider">
                  <div className="flex items-center gap-3 text-text-muted">
                    <Clock size={18} />
                    <span className="text-sm font-medium">Hora</span>
                  </div>
                  {isEditing ? (
                    <input
                      type="time"
                      aria-label="Horário informado"
                      step="1"
                      value={formData.time}
                      onChange={(e) => {
                        setTimeChanged(true);
                        setFormData({ ...formData, time: e.target.value });
                      }}
                      className="bg-bg-base border border-border-divider text-text-main rounded px-2 py-1 text-sm cursor-pointer w-24"
                    />
                  ) : (
                    <span className="text-text-main font-bold text-sm">
                      {formData.time ? compactWallTime(formData.time) : <span aria-label="Horário não informado">—</span>}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between p-3 bg-bg-surface rounded-xl border border-border-divider transition-colors hover:border-border-divider">
                <div className="flex items-center gap-3 text-text-muted">
                  <Tag size={18} />
                  <span className="text-sm font-medium">Categoria</span>
                </div>
                {isEditing ? (
                  <select
                    value={formData.categoryId}
                    onChange={(e) =>
                      setFormData({ ...formData, categoryId: e.target.value })
                    }
                    className="bg-bg-base border border-border-divider text-text-main rounded px-2 py-1 text-sm w-40 cursor-pointer outline-none"
                    required
                  >
                    <option value="">Sem Categoria</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-text-main font-bold text-sm">
                    {categoriaDisplay}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between p-3 bg-bg-surface rounded-xl border border-border-divider transition-colors hover:border-border-divider">
                <div className="flex items-center gap-3 text-text-muted">
                  <Wallet size={18} />
                  <span className="text-sm font-medium">Conta</span>
                </div>
                {isEditing ? (
                  <select
                    value={formData.accountId}
                    onChange={(e) =>
                      setFormData({ ...formData, accountId: e.target.value })
                    }
                    className="bg-bg-base border border-border-divider text-text-main rounded px-2 py-1 text-sm w-40 cursor-pointer outline-none"
                    required
                  >
                    <option value="" disabled>
                      Selecione
                    </option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="min-w-0 pl-2 text-right text-text-main font-bold text-sm [overflow-wrap:anywhere]">
                    {contaDisplay}
                  </span>
                )}
              </div>
            </div>
            <div className="p-6 border-t border-border-divider bg-bg-surface grid grid-cols-2 gap-4">
              {isSystemManaged ? (
                <div className="col-span-2 text-center text-xs text-text-muted py-3 bg-bg-base/50 rounded-xl border border-border-divider border-dashed">
                  Transação gerenciada por outro módulo. Para alterar ou
                  excluir, vá até a tela de origem (Cartões, Metas ou
                  Investimentos).
                </div>
              ) : isEditing ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setFormData(transactionForm(transaction));
                      setTimeChanged(false);
                      setIsEditing(false);
                    }}
                    className="py-3 rounded-xl font-bold text-text-muted hover:bg-bg-button-hover transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || privateMode}
                    title={privateMode ? "Desative a privacidade para salvar" : undefined}
                    className="py-3 rounded-xl font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-900/20 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSaving ? (
                      <Loader2 size={18} className="animate-spin" />
                    ) : (
                      <>
                        <Save size={18} /> Salvar
                      </>
                    )}
                  </button>
                </>
              ) : (
                <>
                  {isForecast&&onCommand&&<button type="button" disabled={privateMode} title={privateMode ? "Desative a privacidade para continuar" : undefined} onClick={()=>onCommand(transaction.type==="TRANSFER"?"realizeTransfer":"settle")} className="col-span-2 py-3 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl bg-emerald-600 text-white font-bold">{transaction.type==="TRANSFER"?"Realizar transferência prevista":"Baixar previsão"}</button>}
                  {canReverse&&onCommand&&<button type="button" disabled={privateMode} title={privateMode ? "Desative a privacidade para continuar" : undefined} onClick={()=>onCommand("reverse")} className="col-span-2 py-3 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl bg-rose-500/10 text-rose-500 font-bold">Estornar parcial ou total</button>}
                  {isForecast&&
                  <button
                    type="button"
                    onClick={() => onDelete(transaction.id)}
                    className="py-3 rounded-xl font-bold text-rose-500 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Trash2 size={18} /> Cancelar previsão
                  </button>}
                  {canEdit&&
                  <button
                    disabled={privateMode}
                    title={privateMode ? "Desative a privacidade para editar" : undefined}
                    type="button"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setFormData(transactionForm(transaction));
                      setTimeChanged(false);
                      setIsEditing(true);
                    }}
                    className="py-3 rounded-xl font-bold bg-bg-surface-hover hover:bg-bg-button-hover text-text-main transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Editar
                  </button>}
                </>
              )}
            </div>
          </motion.form>
        </DialogLayer>
      )}
    </AnimatePresence>
  );
}
