"use client";

import { createContext, ReactNode, useContext, useMemo, useState } from "react";

interface HabitModalContextType {
  isNewHabitOpen: boolean;
  openNewHabit: () => void;
  closeNewHabit: () => void;
}

type HabitModalContextActions = Pick<HabitModalContextType, Extract<keyof HabitModalContextType, `open${string}` | `close${string}`>>;
const Actions = createContext<HabitModalContextActions | undefined>(undefined);
const HabitModalContext = createContext<HabitModalContextType | undefined>(undefined);

export function HabitModalProvider({ children }: { children: ReactNode }) {
  const [isNewHabitOpen, setIsNewHabitOpen] = useState(false);

  const actions = useMemo(() => ({
    openNewHabit: () => setIsNewHabitOpen(true),
    closeNewHabit: () => setIsNewHabitOpen(false),
  }), []);

  const value = useMemo(() => ({
    ...actions,
    isNewHabitOpen,
  }), [actions, isNewHabitOpen]);

  return (
    <Actions.Provider value={actions}>
      <HabitModalContext.Provider value={value}>{children}</HabitModalContext.Provider>
    </Actions.Provider>
  );
}

export const useHabitModals = () => {
  const actions = useContext(Actions);
  if (!actions) throw new Error("useHabitModals deve ser usado dentro do HabitModalProvider");
  return actions;
};

export const useHabitModalState = () => {
  const context = useContext(HabitModalContext);
  if (!context) throw new Error("useHabitModalState deve ser usado dentro do Provider");
  return context;
};