"use client";

import { localDateString } from "@/utils/date";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/contexts/toastContext";
import { useFinanceData } from "@/hooks/useFinanceData";
import { planningService } from "@/services/planningService";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

interface NewPlanModalProps {
  period: Date;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function NewPlanModal({
  period,
  isOpen,
  onClose,
  onSuccess,
}: NewPlanModalProps) {
  const { categories } = useFinanceData();
  const firstDay = localDateString(new Date(period.getFullYear(), period.getMonth(), 1));
  const lastDay = localDateString(new Date(period.getFullYear(), period.getMonth()+1, 0));
  const month = period.toLocaleDateString("pt-BR", {month: "long", year: "numeric"});
  const [isSaving, setIsSaving] = useState(false);
  const toast = useToast();

  const [formData, setFormData] = useState({
    description: "",
    amount: "",
    dueDate: "",
    categoryId: "",
  });

  useEffect(() => {
    if (isOpen) {
      setFormData({ description: "", amount: "", dueDate: "", categoryId: "" });
      setIsSaving(false);
    }
  }, [isOpen]);

  const handleCreate = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (isSaving || formData.dueDate < firstDay || formData.dueDate > lastDay) return;
    setIsSaving(true);
    try {
      await planningService.create({
        description: formData.description,
        amount: Number(formData.amount),
        dueDate: formData.dueDate,
        categoryId: formData.categoryId,
        status: "PENDING",
      });

      onSuccess();
      onClose();
    } catch {
      toast.error("Erro ao criar item de planejamento.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal preventClose={isSaving} isOpen={isOpen} onClose={onClose} title={`Novo planejamento · ${month}`}>
      <form onSubmit={handleCreate}>
        <fieldset disabled={isSaving} className="space-y-4 mt-2">
          <div>
            <label htmlFor="plan-description" className="text-xs text-text-muted font-bold uppercase ml-1">
              Descrição
            </label>
            <input
              required
              id="plan-description"
              value={formData.description}
              onChange={(e) =>
                setFormData({ ...formData, description: e.target.value })
              }
              className="w-full mt-1 bg-bg-base border border-border-divider rounded-xl py-3 px-4 text-text-main focus:outline-none focus:border-emerald-500"
              placeholder="Ex: Faculdade"
            />
          </div>
          <div>
            <label htmlFor="plan-amount" className="text-xs text-text-muted font-bold uppercase ml-1">
              Valor
            </label>
            <div className="relative mt-1">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted font-bold">
                R$
              </span>
              <input
                required
                type="number"
                step="0.01"
                id="plan-amount"
                value={formData.amount}
                min="0.01"
                onChange={(e) =>
                  setFormData({ ...formData, amount: e.target.value })
                }
                className="w-full bg-bg-base border border-border-divider rounded-xl py-3 pl-10 pr-4 text-text-main focus:outline-none focus:border-emerald-500"
                placeholder="0,00"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="plan-dueDate" className="text-xs text-text-muted font-bold uppercase ml-1">
                Vencimento
              </label>
              <input
                required
                type="date" min={firstDay} max={lastDay}
                id="plan-dueDate"
                value={formData.dueDate}
                onChange={(e) =>
                  setFormData({ ...formData, dueDate: e.target.value })
                }
                className="w-full mt-1 bg-bg-base border border-border-divider rounded-xl py-3 px-4 text-text-main focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label htmlFor="plan-categoryId" className="text-xs text-text-muted font-bold uppercase ml-1">
                Categoria
              </label>
              <select
                required
                id="plan-categoryId"
                value={formData.categoryId}
                onChange={(e) =>
                  setFormData({ ...formData, categoryId: e.target.value })
                }
                className="w-full mt-1 bg-bg-base border border-border-divider rounded-xl py-3 px-4 text-text-main focus:outline-none focus:border-emerald-500 appearance-none cursor-pointer"
              >
                <option value="">Selecione</option>
                {categories.filter(c => c.type === "EXPENSE").map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            disabled={isSaving}
            type="submit"
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-xl mt-4 transition cursor-pointer flex justify-center"
          >
            {isSaving ? (
              <Loader2 className="animate-spin" />
            ) : (
              "Adicionar ao Planejamento"
            )}
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}
