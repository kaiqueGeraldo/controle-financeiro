"use client";

import { Goal, GoalHistory } from "@/types";
import { createContext, ReactNode, useContext, useMemo, useState } from "react";

interface GoalModalContextType {
  isNewGoalOpen: boolean;
  goalDepositData: Goal | null;
  goalToDelete: Goal | null;
  goalHistoryToDeleteId: string | null;
  historyToDelete: { item: GoalHistory; parent: Goal } | null;

  openNewGoal: () => void;
  closeNewGoal: () => void;
  openGoalDeposit: (goal: Goal) => void;
  closeGoalDeposit: () => void;
  openDeleteGoal: (goal: Goal) => void;
  closeDeleteGoal: () => void;
  openDeleteGoalHistory: (id: string) => void;
  closeDeleteGoalHistory: () => void;
  openDeleteHistory: (item: GoalHistory, parent: Goal) => void;
  closeDeleteHistory: () => void;
}

type GoalModalContextActions = Pick<GoalModalContextType, Extract<keyof GoalModalContextType, `open${string}` | `close${string}`>>;
const Actions = createContext<GoalModalContextActions | undefined>(undefined);
const GoalModalContext = createContext<GoalModalContextType | undefined>(undefined);

export function GoalModalProvider({ children }: { children: ReactNode }) {
  const [isNewGoalOpen, setIsNewGoalOpen] = useState(false);
  const [goalDepositData, setGoalDepositData] = useState<Goal | null>(null);
  const [goalToDelete, setGoalToDelete] = useState<Goal | null>(null);
  const [goalHistoryToDeleteId, setGoalHistoryToDeleteId] = useState<string | null>(null);
  const [historyToDelete, setHistoryToDelete] = useState<{ item: GoalHistory; parent: Goal } | null>(null);

  const actions = useMemo(() => ({
    openNewGoal: () => setIsNewGoalOpen(true),
    closeNewGoal: () => setIsNewGoalOpen(false),
    openGoalDeposit: (goal: Goal) => setGoalDepositData(goal),
    closeGoalDeposit: () => setGoalDepositData(null),
    openDeleteGoal: (goal: Goal) => setGoalToDelete(goal),
    closeDeleteGoal: () => setGoalToDelete(null),
    openDeleteGoalHistory: (id: string) => setGoalHistoryToDeleteId(id),
    closeDeleteGoalHistory: () => setGoalHistoryToDeleteId(null),
    openDeleteHistory: (item: GoalHistory, parent: Goal) => setHistoryToDelete({ item, parent }),
    closeDeleteHistory: () => setHistoryToDelete(null),
  }), []);

  const value = useMemo(() => ({
    ...actions,
    isNewGoalOpen,
    goalDepositData,
    goalToDelete,
    goalHistoryToDeleteId,
    historyToDelete,
  }), [actions, isNewGoalOpen, goalDepositData, goalToDelete, goalHistoryToDeleteId, historyToDelete]);

  return (
    <Actions.Provider value={actions}>
      <GoalModalContext.Provider value={value}>{children}</GoalModalContext.Provider>
    </Actions.Provider>
  );
}

export const useGoalModals = () => {
  const actions = useContext(Actions);
  if (!actions) throw new Error("useGoalModals deve ser usado dentro do GoalModalProvider");
  return actions;
};

export const useGoalModalState = () => {
  const context = useContext(GoalModalContext);
  if (!context) throw new Error("useGoalModalState deve ser usado dentro do Provider");
  return context;
};