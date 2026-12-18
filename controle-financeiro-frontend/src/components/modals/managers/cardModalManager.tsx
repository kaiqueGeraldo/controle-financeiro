"use client";

import { NewCardModal } from "@/components/forms/newCardModal";
import { NewCardTransactionModal } from "@/components/forms/newCardTransactionModal";
import { PayInvoiceModal } from "@/components/forms/payInvoiceModal";
import { ConfirmationModal } from "@/components/modals/confirmModal";
import { useCardModalState } from "@/contexts/modals/cardModalContext";
import { useFinanceData } from "@/hooks/useFinanceData";
import { cardService } from "@/services/cardService";

export function CardModalManager() {
  const modals = useCardModalState();
  const finance = useFinanceData();

  const handleCardsRefresh = () => {
    // The card listener already reconciles accounts and the active invoice.
    window.dispatchEvent(new Event("refreshCards"));
  };

  return (
    <>
      <NewCardModal
        isOpen={modals.isNewCardOpen}
        onClose={modals.closeNewCard}
        onSuccess={handleCardsRefresh}
      />

      <NewCardTransactionModal
        isOpen={modals.newCardTransactionCardId !== undefined}
        onClose={modals.closeNewCardTransaction}
        onSuccess={handleCardsRefresh}
        categories={finance.categories}
        defaultCardId={modals.newCardTransactionCardId}
      />

      <PayInvoiceModal
        isOpen={!!modals.payInvoiceData}
        onClose={modals.closePayInvoice}
        onSuccess={async()=>{await modals.payInvoiceData?.reconcile();}}
        ownerId={modals.payInvoiceData?.ownerId}
        cardId={modals.payInvoiceData?.card?.id || ""}
        cardName={modals.payInvoiceData?.card?.name || ""}
        accounts={finance.accounts}
        currentInvoiceValue={modals.payInvoiceData?.payableAmount ?? 0}
        originalConsumption={modals.payInvoiceData?.invoiceTotal ?? 0}
        creditBalance={modals.payInvoiceData?.card.creditBalance ?? 0}
        month={modals.payInvoiceData?.month || 1}
        year={modals.payInvoiceData?.year || 2024}
      />

      <ConfirmationModal
        isOpen={!!modals.cardToDeleteId}
        onClose={modals.closeDeleteCard}
        title="Excluir Cartão"
        message="Tem certeza? Todas as faturas e compras vinculadas a este cartão serão apagadas permanentemente. Isso impactará seu extrato e planejamento."
        onConfirm={async () => {
          if (modals.cardToDeleteId) {
            await cardService.delete(modals.cardToDeleteId);
            handleCardsRefresh();
            modals.closeDeleteCard();
          }
        }}
      />
    </>
  );
}
