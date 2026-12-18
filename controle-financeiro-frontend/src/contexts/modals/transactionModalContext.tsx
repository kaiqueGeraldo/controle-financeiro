"use client";

import { createContext, useContext, useState, ReactNode, useMemo } from "react";

interface TransactionModalContextType {
  isNewTransactionOpen: boolean;
  transactionToDeleteId: string | null;
  openNewTransaction: () => void;
  closeNewTransaction: () => void;
  openDeleteTransaction: (id: string) => void;
  closeDeleteTransaction: () => void;
}

type TransactionModalContextActions = Pick<TransactionModalContextType, Extract<keyof TransactionModalContextType, `open${string}` | `close${string}`>>;
const Actions = createContext<TransactionModalContextActions | undefined>(undefined);
const TransactionModalContext = createContext<TransactionModalContextType | undefined>(undefined);

export function TransactionModalProvider({ children }: { children: ReactNode }) {
  const [isNewTransactionOpen, setIsNewTransactionOpen] = useState(false);
  const [transactionToDeleteId, setTransactionToDeleteId] = useState<string | null>(null);

  const actions = useMemo(() => ({
    openNewTransaction: () => setIsNewTransactionOpen(true),
    closeNewTransaction: () => setIsNewTransactionOpen(false),
    openDeleteTransaction: (id: string) => setTransactionToDeleteId(id),
    closeDeleteTransaction: () => setTransactionToDeleteId(null),
  }), []);

  const value = useMemo(() => ({
    ...actions,
    isNewTransactionOpen,
    transactionToDeleteId,
  }), [actions, isNewTransactionOpen, transactionToDeleteId]);

  return (
    <Actions.Provider value={actions}>
      <TransactionModalContext.Provider value={value}>{children}</TransactionModalContext.Provider>
    </Actions.Provider>
  );
}

export const useTransactionModals = () => {
  const actions = useContext(Actions);
  if (!actions) throw new Error("useTransactionModals deve ser usado dentro do TransactionModalProvider");
  return actions;
};

export const useTransactionModalState = () => {
  const context = useContext(TransactionModalContext);
  if (!context) throw new Error("useTransactionModalState deve ser usado dentro do Provider");
  return context;
};