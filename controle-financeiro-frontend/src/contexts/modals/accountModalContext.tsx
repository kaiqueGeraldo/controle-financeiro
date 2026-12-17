"use client";

import { createContext, ReactNode, useContext, useMemo, useState } from "react";

interface AccountModalContextType {
  isManageAccountOpen: boolean;
  openManageAccount: () => void;
  closeManageAccount: () => void;
}

type AccountModalContextActions = Pick<AccountModalContextType, Extract<keyof AccountModalContextType, `open${string}` | `close${string}`>>;
const Actions = createContext<AccountModalContextActions | undefined>(undefined);
const AccountModalContext = createContext<AccountModalContextType | undefined>(
  undefined,
);

export function AccountModalProvider({ children }: { children: ReactNode }) {
  const [isManageAccountOpen, setIsManageAccountOpen] = useState(false);

  const actions = useMemo(() => ({
    openManageAccount: () => setIsManageAccountOpen(true),
    closeManageAccount: () => setIsManageAccountOpen(false),
  }), []);

  const value = useMemo(() => ({
    ...actions,
    isManageAccountOpen,
  }), [actions, isManageAccountOpen]);

  return (
    <Actions.Provider value={actions}>
      <AccountModalContext.Provider value={value}>{children}</AccountModalContext.Provider>
    </Actions.Provider>
  );
}

export const useAccountModals = () => {
  const actions = useContext(Actions);
  if (!actions) throw new Error("useAccountModals deve ser usado dentro do AccountModalProvider");
  return actions;
};

export const useAccountModalState = () => {
  const context = useContext(AccountModalContext);
  if (!context)
    throw new Error("useAccountModalState deve ser usado dentro do Provider");
  return context;
};
