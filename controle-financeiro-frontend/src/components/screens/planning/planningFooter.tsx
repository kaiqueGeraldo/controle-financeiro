import { monetaryAggregate } from "@/utils/monetaryAggregate";
import { PrivacyBlur } from "@/components/ui/privacyBlur";
import { useUser } from "@/hooks/useUser";
import { formatCurrency } from "@/utils/format";
import { Check, Pencil, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

interface PlanningFooterProps {
  income: number;
  expenses: number | null;
  remaining: number | null;
  onUpdateIncome: (val: number) => Promise<void | boolean>;
}

export function PlanningFooter({ income, expenses, remaining, onUpdateIncome }: PlanningFooterProps) {
  const { user } = useUser();
  const hidden = !!user?.privacyMode;
  const [isEditing, setIsEditing] = useState(false);
  const [tempIncome, setTempIncome] = useState("");

  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useLayoutEffect(() => {
    if (wasEditing.current && !isEditing) editButton.current?.focus();
    wasEditing.current = isEditing;
  }, [isEditing]);

  const [saving, setSaving] = useState(false);
  const incomeValue = Number(tempIncome);
  const valid = tempIncome.trim() !== "" && incomeValue >= 0 && monetaryAggregate([incomeValue]) !== null;
  const handleSave = async () => {
    if (hidden || saving || !valid) return;
    setSaving(true);
    try {
      if (await onUpdateIncome(incomeValue) !== false) setIsEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const startEditing = () => {
    setTempIncome(income.toString());
    setIsEditing(true);
  };

  return (
    <div className="fixed bottom-0 left-0 xl:left-72 right-0 bg-bg-base/90 backdrop-blur-xl border-t border-border-divider p-3 md:p-6 z-30 shadow-[0_-5px_20px_rgba(0,0,0,0.3)]">
      <div className="max-w-5xl mx-auto flex justify-between items-center px-1 md:px-0">
        
        {/* Coluna Receita */}
        <div className="flex flex-col items-start md:items-start">
          <div className="flex items-center gap-2">
            <span className="text-[9px] md:text-[10px] uppercase tracking-wider text-text-muted font-bold whitespace-nowrap">
              <span className="hidden sm:inline">Receita Estimada</span>
              <span className="sm:hidden">Receitas</span>
            </span>
          </div>

          {hidden ? <PrivacyBlur>{formatCurrency(income)}</PrivacyBlur> : isEditing ? (
            <div
              className="flex items-center gap-1 md:gap-2 mt-1"
              onKeyDown={event => {
                if (saving || event.key !== "Escape") return;
                event.preventDefault();
                setIsEditing(false);
              }}
            >
              <input
                aria-label="Receita estimada"
                type="number" min="0" step="0.01" disabled={saving} aria-invalid={!valid}
                value={tempIncome}
                onChange={(e) => setTempIncome(e.target.value)}
                className="w-20 md:w-24 bg-bg-surface-hover border border-border-divider text-text-main text-xs rounded p-1 px-2 outline-none focus:border-emerald-500"
                autoFocus
              />
              <button aria-label="Salvar receita" disabled={!valid || saving} onClick={handleSave} className="text-emerald-500"><Check size={16} /></button>
              <button aria-label="Cancelar edição da receita" disabled={saving} onClick={() => setIsEditing(false)} className="text-rose-500"><X size={16} /></button>
            </div>
          ) : (
            <button ref={editButton} type="button" aria-label={`Editar receita estimada de ${formatCurrency(income)}`} onClick={startEditing} className="text-sm md:text-xl font-bold text-emerald-500 cursor-pointer flex items-center gap-1">
              {formatCurrency(income)}
              <Pencil size={12} className="text-text-muted" />
            </button>
          )}
        </div>

        <div className="h-6 md:h-8 w-px bg-bg-surface-hover mx-2"></div>

        {/* Coluna Despesas */}
        <div className="flex flex-col items-start md:items-start">
          <span className="text-[9px] md:text-[10px] uppercase tracking-wider text-text-muted font-bold whitespace-nowrap">
            <span className="hidden sm:inline">Despesas Planejadas</span>
            <span className="sm:hidden">Despesas</span>
          </span>
          <span className="text-sm md:text-xl font-bold text-rose-500">
            <PrivacyBlur>{expenses === null ? "—" : formatCurrency(expenses)}</PrivacyBlur>
          </span>
        </div>

        <div className="h-6 md:h-8 w-px bg-bg-surface-hover mx-2"></div>

        {/* Coluna Sobra */}
        <div className="flex flex-col items-end md:items-end bg-bg-surface/50 px-2 md:px-4 py-1 rounded-lg md:rounded-xl border border-border-divider/50">
          <span className="text-[9px] md:text-[10px] uppercase tracking-wider text-text-muted font-bold whitespace-nowrap">
            <span className="hidden sm:inline">Sobra Prevista</span>
            <span className="sm:hidden">Sobra</span>
          </span>
          <span className={`text-base md:text-2xl font-bold whitespace-nowrap ${hidden || remaining === null ? "text-text-main" : remaining >= 0 ? "text-blue-400" : "text-rose-400"}`}>
            <PrivacyBlur>{remaining === null ? "—" : (remaining > 0 ? "+" : "") + formatCurrency(remaining)}</PrivacyBlur>
          </span>
        </div>
        
      </div>
    </div>
  );
}
