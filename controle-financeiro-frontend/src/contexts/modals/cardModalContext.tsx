"use client";

import { CreditCard } from "@/services/cardService";
import { createContext, ReactNode, useContext, useMemo, useState } from "react";

export type PayInvoiceData = {
  card: CreditCard;
  invoiceTotal: number;
  payableAmount: number;
  ownerId: string;
  reconcile: () => Promise<void>;
  month: number;
  year: number;
} | null;

interface CardModalContextType {
  isNewCardOpen: boolean;
  newCardTransactionCardId: string | undefined;
  payInvoiceData: PayInvoiceData;
  cardToDeleteId: string | null;
  
  openNewCard: () => void;
  closeNewCard: () => void;
  openNewCardTransaction: (cardId?: string) => void;
  closeNewCardTransaction: () => void;
  openPayInvoice: (data: PayInvoiceData) => void;
  closePayInvoice: () => void;
  openDeleteCard: (id: string) => void;
  closeDeleteCard: () => void;
}

type CardModalContextActions = Pick<CardModalContextType, Extract<keyof CardModalContextType, `open${string}` | `close${string}`>>;
const Actions = createContext<CardModalContextActions | undefined>(undefined);
const CardModalContext = createContext<CardModalContextType | undefined>(undefined);

export function CardModalProvider({ children }: { children: ReactNode }) {
  const [isNewCardOpen, setIsNewCardOpen] = useState(false);
  const [isNewCardTransactionOpen, setIsNewCardTransactionOpen] = useState(false);
  const [newCardTransactionCardId, setNewCardTransactionCardId] = useState<string | undefined>(undefined);
  const [payInvoiceData, setPayInvoiceData] = useState<PayInvoiceData>(null);
  const [cardToDeleteId, setCardToDeleteId] = useState<string | null>(null);

  const actions = useMemo(() => ({
    openNewCard: () => setIsNewCardOpen(true),
    closeNewCard: () => setIsNewCardOpen(false),
    openNewCardTransaction: (id?: string) => { setNewCardTransactionCardId(id); setIsNewCardTransactionOpen(true); },
    closeNewCardTransaction: () => { setIsNewCardTransactionOpen(false); setNewCardTransactionCardId(undefined); },
    openPayInvoice: (data: PayInvoiceData) => setPayInvoiceData(data),
    closePayInvoice: () => setPayInvoiceData(null),
    openDeleteCard: (id: string) => setCardToDeleteId(id),
    closeDeleteCard: () => setCardToDeleteId(null),
  }), []);

  const value = useMemo(() => ({
    ...actions,
    isNewCardOpen,
    newCardTransactionCardId: isNewCardTransactionOpen ? newCardTransactionCardId : undefined,
    payInvoiceData,
    cardToDeleteId,
  }), [actions, isNewCardOpen, isNewCardTransactionOpen, newCardTransactionCardId, payInvoiceData, cardToDeleteId]);

  return (
    <Actions.Provider value={actions}>
      <CardModalContext.Provider value={value}>{children}</CardModalContext.Provider>
    </Actions.Provider>
  );
}

export const useCardModals = () => {
  const actions = useContext(Actions);
  if (!actions) throw new Error("useCardModals deve ser usado dentro do CardModalProvider");
  return actions;
};

export const useCardModalState = () => {
  const context = useContext(CardModalContext);
  if (!context) throw new Error("useCardModalState deve ser usado dentro do CardModalProvider");
  return context;
};
