"use client";

import { NewHabitModal } from "@/components/forms/newHabitModal";
import { useHabitModalState } from "@/contexts/modals/habitModalContext";

export function HabitModalManager() {
  const { isNewHabitOpen, closeNewHabit } = useHabitModalState();

  return <NewHabitModal isOpen={isNewHabitOpen} onClose={closeNewHabit} />;
}