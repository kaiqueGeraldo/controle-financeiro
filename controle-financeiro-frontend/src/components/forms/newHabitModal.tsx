"use client";

import { Modal } from "@/components/ui/modal";
import { useGoalsContext } from "@/contexts/goalsContext";
import { useHabitsContext } from "@/contexts/habitsContext";
import { useToast } from "@/contexts/toastContext";
import { habitService } from "@/services/habitService";
import { HabitFrequency } from "@/types";
import {
  BookOpen,
  Droplets,
  Dumbbell,
  Flame,
  Loader2,
  Moon,
  Sunrise,
  Target,
  Zap,
} from "lucide-react";
import { useEffect, useId, useState } from "react";

interface NewHabitModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ICONS = [
  { name: "Flame", label: "Chama", icon: <Flame size={20} /> },
  { name: "Droplets", label: "Gotas", icon: <Droplets size={20} /> },
  { name: "BookOpen", label: "Livro", icon: <BookOpen size={20} /> },
  { name: "Dumbbell", label: "Halter", icon: <Dumbbell size={20} /> },
  { name: "Zap", label: "Raio", icon: <Zap size={20} /> },
  { name: "Sunrise", label: "Amanhecer", icon: <Sunrise size={20} /> },
  { name: "Moon", label: "Lua", icon: <Moon size={20} /> },
  { name: "Target", label: "Alvo", icon: <Target size={20} /> },
];

const COLORS = [
  { name: "EMERALD", label: "Verde esmeralda", hex: "#10b981" },
  { name: "BLUE", label: "Azul", hex: "#3b82f6" },
  { name: "PURPLE", label: "Roxo", hex: "#8b5cf6" },
  { name: "ROSE", label: "Rosa", hex: "#f43f5e" },
  { name: "AMBER", label: "Âmbar", hex: "#f59e0b" },
];

export function NewHabitModal({
  isOpen,
  onClose,
}: NewHabitModalProps) {
  const formId = useId();
  const { goals } = useGoalsContext();
  const { habits, refreshHabits } = useHabitsContext();
  const [isLoading, setIsLoading] = useState(false);
  const toast = useToast();

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    icon: "Flame",
    color: "EMERALD",
    frequency: "DAILY" as HabitFrequency,
    weeklyGoal: "",
    goalId: "",
  });

  useEffect(() => {
    if (isOpen) {
      setFormData({
        name: "",
        description: "",
        icon: "Flame",
        color: "EMERALD",
        frequency: "DAILY",
        weeklyGoal: "",
        goalId: "",
      });
      setIsLoading(false);
    }
  }, [isOpen]);

  const linkedGoalIds = habits.map((h) => h.goalId).filter(Boolean);
  const availableGoals = goals.filter(
    (g) => g.type === "NUMERIC" && !linkedGoalIds.includes(g.id),
  );

  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (
      formData.frequency === "WEEKLY_GOAL" &&
      (!formData.weeklyGoal || Number(formData.weeklyGoal) <= 0)
    ) {
      toast.error("Informe a quantidade de vezes na semana.");
      return;
    }

    setIsLoading(true);
    try {
      await habitService.create({
        name: formData.name,
        description: formData.description,
        icon: formData.icon,
        color: formData.color,
        frequency: formData.frequency,
        weeklyGoal:
          formData.frequency === "WEEKLY_GOAL"
            ? Number(formData.weeklyGoal)
            : undefined,
        goalId: formData.goalId || undefined,
      });

      await refreshHabits(true);
      onClose();
    } catch {
      toast.error("Erro ao criar hábito.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Novo Hábito">
      <form onSubmit={handleSubmit} className="space-y-4 mt-2">
        <div>
          <label htmlFor={`${formId}-name`} className="text-xs text-text-muted font-bold uppercase ml-1">
            Nome do Hábito
          </label>
          <input
            id={`${formId}-name`}
            required
            placeholder="Ex: Beber 3L de Água"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            className="w-full bg-bg-base border border-border-divider rounded-xl px-4 py-3 text-text-main focus:outline-none focus:border-emerald-500 transition-colors mt-1"
          />
        </div>

        <div>
          <label htmlFor={`${formId}-description`} className="text-xs text-text-muted font-bold uppercase ml-1">
            Descrição / Regra (Opcional)
          </label>
          <input
            id={`${formId}-description`}
            placeholder="Ex: Deixar garrafa na mesa"
            value={formData.description}
            onChange={(e) =>
              setFormData({ ...formData, description: e.target.value })
            }
            className="w-full bg-bg-base border border-border-divider rounded-xl px-4 py-3 text-text-main text-sm focus:outline-none focus:border-emerald-500 transition-colors mt-1"
          />
        </div>

        <div>
          <label className="text-xs text-text-muted font-bold uppercase ml-1">
            Frequência
          </label>
          <div className="flex bg-bg-base p-1 rounded-xl border border-border-divider mt-1">
            <button
              type="button"
              aria-pressed={formData.frequency === "DAILY"}
              onClick={() => setFormData({ ...formData, frequency: "DAILY" })}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${formData.frequency === "DAILY" ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 shadow-sm" : "text-text-muted hover:text-text-main"}`}
            >
              Todos os dias
            </button>
            <button
              type="button"
              aria-pressed={formData.frequency === "WEEKLY_GOAL"}
              onClick={() =>
                setFormData({ ...formData, frequency: "WEEKLY_GOAL" })
              }
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${formData.frequency === "WEEKLY_GOAL" ? "bg-blue-500/10 text-blue-500 border border-blue-500/20 shadow-sm" : "text-text-muted hover:text-text-main"}`}
            >
              Meta na Semana
            </button>
          </div>
        </div>

        {formData.frequency === "WEEKLY_GOAL" && (
          <div>
            <label htmlFor={`${formId}-weeklyGoal`} className="text-xs text-text-muted font-bold uppercase ml-1">
              Quantas vezes na semana?
            </label>
            <input
              id={`${formId}-weeklyGoal`}
              required
              type="number"
              min="1"
              max="7"
              placeholder="Ex: 4"
              value={formData.weeklyGoal}
              onChange={(e) =>
                setFormData({ ...formData, weeklyGoal: e.target.value })
              }
              className="w-full bg-bg-base border border-border-divider rounded-xl px-4 py-3 text-text-main focus:outline-none focus:border-blue-500 mt-1"
            />
          </div>
        )}

        <div>
          <label htmlFor={`${formId}-goalId`} className="text-xs text-text-muted font-bold uppercase ml-1">
            Vincular à Meta (Opcional)
          </label>
          <select
            id={`${formId}-goalId`}
            value={formData.goalId}
            onChange={(e) =>
              setFormData({ ...formData, goalId: e.target.value })
            }
            className="w-full bg-bg-base border border-border-divider rounded-xl py-3 px-4 text-text-main appearance-none focus:outline-none focus:border-emerald-500 mt-1 cursor-pointer"
          >
            <option value="">Sem vínculo (Apenas rastrear ofensiva)</option>
            {availableGoals.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title} (Alvo: {goal.targetValue})
              </option>
            ))}
          </select>
          <p className="text-[10px] text-text-muted mt-1 ml-1">
            Se vinculado, ao concluir este hábito, a meta numérica subirá
            automaticamente.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 pt-2">
          <div>
            <label className="text-xs text-text-muted font-bold uppercase ml-1">
              Ícone
            </label>
            <div className="flex gap-2 mt-2 overflow-x-auto custom-scroll pb-2">
              {ICONS.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  aria-label={`Ícone ${item.label}`}
                  aria-pressed={formData.icon === item.name}
                  onClick={() => setFormData({ ...formData, icon: item.name })}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer shrink-0 border transition-all
                                ${formData.icon === item.name ? "bg-bg-surface-hover border-emerald-500 text-emerald-500" : "bg-bg-surface border-border-divider text-text-muted"}`}
                >
                  {item.icon}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs text-text-muted font-bold uppercase ml-1">
              Cor
            </label>
            <div className="flex gap-3 mt-2 flex-wrap">
              {COLORS.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  aria-label={`Cor ${c.label}`}
                  aria-pressed={formData.color === c.name}
                  onClick={() => setFormData({ ...formData, color: c.name })}
                  className={`w-8 h-8 rounded-full cursor-pointer border-2 transition-transform hover:scale-110 ${formData.color === c.name ? "border-white scale-110" : "border-transparent"}`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </div>
        </div>

        <button
          disabled={isLoading}
          type="submit"
          className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3.5 rounded-xl mt-4 flex justify-center items-center gap-2 transition cursor-pointer shadow-lg shadow-emerald-900/20"
        >
          {isLoading ? <Loader2 className="animate-spin" /> : "Criar Hábito"}
        </button>
      </form>
    </Modal>
  );
}
