import { Modal } from "@/components/ui/modal";
import { Category, PlanItem, UpdatePlanItemDTO } from "@/types";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { ApiError } from "@/services/api";
import { formatCurrency } from "@/utils/format";
import { formatCalendarDate } from "@/utils/date";
import { DialogLayer, dialogPanel } from "@/components/ui/dialogMotion";
import { AnimatePresence, motion } from "framer-motion";
import { Calendar, Loader2, Save, Tag, Trash2, X } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";

interface PlanningDetailsProps {
  privacyMode?: boolean;
  isOpen: boolean;
  onClose: () => void;
  item: PlanItem | undefined;
  categories: Category[];
  onUpdate: (id: string, data: UpdatePlanItemDTO) => Promise<void>;
  onDelete: (id: string) => void;
}

export function PlanningDetails({
  privacyMode,
  isOpen,
  onClose,
  item,
  categories,
  onUpdate,
  onDelete,
}: PlanningDetailsProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState({ description: "", amount: "", dueDate: "", categoryId: "" });
  const [error, setError] = useState<string | null>(null);
  const dueHintId = React.useId();
  const submitting = useRef(false);
  const editingIdentity = useRef<string | null>(null);

  const editButton = useRef<HTMLButtonElement>(null);
  const closeDetails = () => {
    if (submitting.current) return;
    if (isEditing) {
      setIsEditing(false);
      setError(null);
      return;
    }
    onClose();
  };
  const dialogRef = useDialogFocus<HTMLFormElement>(!privacyMode && isOpen && !!item, closeDetails);

  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !isEditing && isOpen) editButton.current?.focus();
    wasEditing.current = isEditing;
  }, [isEditing, isOpen]);

  const isInvoice = item && !!item.cardId;

  useEffect(() => {
    if (!isOpen) editingIdentity.current = null;
    if (item && isOpen && editingIdentity.current !== item.id) {
      editingIdentity.current = item.id;
      setFormData({
        description: item.description,
        amount: String(item.amount),
        dueDate: item.dueDate,
        categoryId: item.categoryId ?? "",
      });
      setIsEditing(false);
      setError(null);
    }
  }, [item, isOpen]);

  const handleSave = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!item || isInvoice || submitting.current) return;
    submitting.current = true;
    setError(null);
    setIsSaving(true);
    try {
      await onUpdate(item.id, { ...formData, amount: Number(formData.amount), categoryId: formData.categoryId || null });
      setIsEditing(false);
    } catch (failure) {
      setError(failure instanceof ApiError && failure.requiresReconciliation
        ? "Não foi possível confirmar a edição. Recarregue o planejamento antes de tentar novamente."
        : failure instanceof Error ? failure.message : "Erro ao editar planejamento.");
    } finally {
      submitting.current = false;
      setIsSaving(false);
    }
  };

  if (privacyMode) {
    return <Modal isOpen={isOpen} onClose={onClose} title="Modo privado">
      <p>Desative a privacidade para continuar.</p>
    </Modal>;
  }
  const categoryDisplay =
    item?.categoryName ||
    "Geral";

  const firstDay = item ? item.dueDate.slice(0, 7) + "-01" : undefined;
  const monthEnd = new Date(0);
  if (item) monthEnd.setUTCFullYear(Number(item.dueDate.slice(0, 4)), Number(item.dueDate.slice(5, 7)), 0);
  const lastDay = item ? item.dueDate.slice(0, 7) + "-" + monthEnd.getUTCDate() : undefined;

  return (
    <AnimatePresence>
      {isOpen && item && (
        <DialogLayer className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* BACKDROP COM FADE */}
          <div
            onClick={closeDetails}
            className="absolute inset-0 bg-bg-base/80 cursor-pointer"
          />

          {/* CARD EXPANDIDO */}
          <motion.form
            variants={dialogPanel}
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={`Detalhes de ${item.description}`}
            onSubmit={handleSave}
            className="w-full max-w-lg bg-bg-surface border border-border-divider rounded-3xl overflow-hidden shadow-2xl relative z-10 flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="p-6 border-b border-border-divider relative bg-bg-surface">
              <button
                type="button"
                data-dialog-close
                aria-label={isEditing ? "Cancelar edição" : "Fechar detalhes"}
                aria-disabled={isSaving}
                onClick={closeDetails}
                className="absolute top-4 right-4 p-2 bg-black/20 hover:bg-black/40 rounded-full text-text-main transition cursor-pointer z-20"
              >
                <X size={20} />
              </button>

              <div className="flex gap-5">
                {/* ÍCONE EXPANDIDO */}
                <div
                  className="w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 bg-bg-surface-hover text-text-muted"
                >
                  <Calendar size={32} />
                </div>

                <div className="flex-1 pt-1">
                  <p className="text-text-muted text-xs uppercase font-bold tracking-wider mb-1">
                    Detalhes do Planejamento
                  </p>

                  {isEditing && !isInvoice ? (
                    <input
                      required
                      aria-label="Descrição"
                      value={formData.description}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          description: e.target.value,
                        })
                      }
                      className="bg-bg-base border border-border-divider text-text-main text-xl font-bold rounded-lg px-2 py-1 w-full focus:outline-none focus:border-emerald-500"
                      autoFocus
                    />
                  ) : (
                    /* TÍTULO EXPANDIDO */
                    <h3
                      className="text-2xl font-bold text-text-main leading-tight"
                    >
                      {item.description}
                    </h3>
                  )}

                  {isInvoice && (
                    <span className="text-[10px] text-purple-400 mt-1 block">
                      Vinculado à Fatura do Cartão
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-6">
                <p className="text-text-muted text-xs uppercase font-bold mb-1">
                  Valor Previsto
                </p>
                {isEditing && !isInvoice ? (
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted font-bold">
                      R$
                    </span>
                    <input
                      required
                      aria-label="Valor previsto"
                      type="number"
                      value={formData.amount}
                      min="0.01"
                      step="0.01"
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          amount: e.target.value,
                        })
                      }
                      className="bg-bg-base border border-border-divider text-text-main text-3xl font-bold rounded-lg pl-10 pr-2 py-1 w-full focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                ) : (
                  /* VALOR EXPANDIDO */
                  <p
                    className="text-4xl font-bold text-text-main"
                  >
                    {formatCurrency(Number(item.amount))}
                  </p>
                )}
              </div>
            </div>

            {/* Conteúdo do Corpo (Fade In) */}
            <div
              className="p-6 space-y-4 overflow-y-auto custom-scroll flex-1 bg-bg-base/50"
            >
              {/* Data de Vencimento */}
              <div className="rounded-xl border border-border-divider bg-bg-surface p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 text-text-muted">
                    <Calendar size={18} />
                    <span className="text-sm font-medium">Vencimento</span>
                  </div>
                  {isEditing ? (
                    <input
                      aria-label="Vencimento"
                      aria-describedby={dueHintId}
                      type="date"
                      min={firstDay}
                      max={lastDay}
                      value={formData.dueDate}
                      onChange={(e) =>
                        setFormData({ ...formData, dueDate: e.target.value })
                      }
                      className="bg-bg-base border border-border-divider text-text-main rounded px-2 py-1 text-sm scheme-dark cursor-pointer"
                      required
                    />
                  ) : (
                    <span className="text-text-main font-bold text-sm">
                      {formatCalendarDate(item.dueDate)}
                    </span>
                  )}
                </div>
                {isEditing && (
                  <p id={dueHintId} className="mt-2 text-xs leading-relaxed text-text-muted">
                    O vencimento deve permanecer no mês deste planejamento.
                  </p>
                )}
              </div>

              {/* Categoria */}
              <div className="flex items-center justify-between p-3 bg-bg-surface rounded-xl border border-border-divider transition-colors hover:border-border-divider">
                <div className="flex items-center gap-3 text-text-muted">
                  <Tag size={18} />
                  <span className="text-sm font-medium">Categoria</span>
                </div>
                {isEditing ? (
                  <select
                    aria-label="Categoria"
                    value={formData.categoryId}
                    onChange={(e) =>
                      setFormData({ ...formData, categoryId: e.target.value })
                    }
                    className="bg-bg-base border border-border-divider text-text-main rounded px-2 py-1 text-sm w-40 cursor-pointer outline-none"
                  >
                    <option value="">Sem categoria</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-text-main font-bold text-sm">
                    {categoryDisplay}
                  </span>
                )}
              </div>
            </div>

            {/* Footer Actions */}
            {error && <p role="alert" className="px-6 py-2 text-sm text-rose-500">{error}</p>}
            <div className="p-6 border-t border-border-divider bg-bg-surface grid grid-cols-2 gap-4">
              {isEditing ? (
                <>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={closeDetails}
                    className="py-3 rounded-xl font-bold text-text-muted hover:bg-zinc-200 transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    aria-label={isSaving ? "Salvando" : "Salvar"}
                    disabled={isSaving}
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
                  {isInvoice ? (
                    <div className="col-span-2 text-center text-xs text-text-muted py-3 bg-bg-base/50 rounded-xl border border-border-divider border-dashed">
                      Este item é gerenciado pela fatura do cartão.
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onDelete(item.id)}
                        className="py-3 rounded-xl font-bold text-rose-500 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Trash2 size={18} /> Excluir
                      </button>
                      <button
                        ref={editButton}
                        type="button"
                        onClick={() => {
                          setFormData({ description: item.description, amount: String(item.amount), dueDate: item.dueDate, categoryId: item.categoryId ?? "" });
                          setError(null);
                          setIsEditing(true);
                        }}
                        className="py-3 rounded-xl font-bold bg-bg-surface-hover hover:bg-zinc-200 text-text-main transition cursor-pointer"
                      >
                        Editar
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </motion.form>
        </DialogLayer>
      )}
    </AnimatePresence>
  );
}
