"use client";

import { Investment } from "@/types";
import { createContext, ReactNode, useContext, useMemo, useState } from "react";

interface InvestmentModalContextType {
  isNewAssetOpen: boolean;
  operationAsset: Investment | null;

  openNewAsset: () => void;
  closeNewAsset: () => void;
  openOperation: (asset: Investment) => void;
  closeOperation: () => void;
}

type InvestmentModalContextActions = Pick<InvestmentModalContextType, Extract<keyof InvestmentModalContextType, `open${string}` | `close${string}`>>;
const Actions = createContext<InvestmentModalContextActions | undefined>(undefined);
const InvestmentModalContext = createContext<InvestmentModalContextType | undefined>(undefined);

export function InvestmentModalProvider({ children }: { children: ReactNode }) {
  const [isNewAssetOpen, setIsNewAssetOpen] = useState(false);
  const [operationAsset, setOperationAsset] = useState<Investment | null>(null);

  const actions = useMemo(() => ({
    openNewAsset: () => setIsNewAssetOpen(true),
    closeNewAsset: () => setIsNewAssetOpen(false),
    openOperation: (asset: Investment) => setOperationAsset(asset),
    closeOperation: () => setOperationAsset(null),
  }), []);

  const value = useMemo(() => ({
    ...actions,
    isNewAssetOpen,
    operationAsset,
  }), [actions, isNewAssetOpen, operationAsset]);

  return (
    <Actions.Provider value={actions}>
      <InvestmentModalContext.Provider value={value}>{children}</InvestmentModalContext.Provider>
    </Actions.Provider>
  );
}

export const useInvestmentModals = () => {
  const actions = useContext(Actions);
  if (!actions) throw new Error("useInvestmentModals deve ser usado dentro do InvestmentModalProvider");
  return actions;
};

export const useInvestmentModalState = () => {
  const context = useContext(InvestmentModalContext);
  if (!context) throw new Error("useInvestmentModalState deve ser usado dentro do Provider");
  return context;
};