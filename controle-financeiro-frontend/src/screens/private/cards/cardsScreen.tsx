"use client";

import { ArchivedInvoices } from "@/components/screens/cards/archivedInvoices";
import { ArchiveLink } from "@/components/screens/configuracoes/archiveLink";

import { NewCardTransactionModal } from "@/components/forms/newCardTransactionModal";
import { PayInvoiceModal } from "@/components/forms/payInvoiceModal";
import { ReorderModal } from "@/components/forms/reorderModal";
import { ConfirmationModal } from "@/components/modals/confirmModal";
import { CardsSummary } from "@/components/screens/cards/cardsSummary";
import { CreditCardItem } from "@/components/screens/cards/creditCardItem";
import { InvoiceDetails } from "@/components/screens/cards/invoiceDetails";
import { DataLoadError } from "@/components/screens/dashboard/dataLoadError";
import { useCardModals } from "@/contexts/modals/cardModalContext";
import { useCards } from "@/hooks/useCards";
import { cardService } from "@/services/cardService";
import { ArrowUpDown, CreditCard, Loader2, Plus, Receipt } from "lucide-react";
import { useToast } from "@/contexts/toastContext";
import { ApiError } from "@/services/api";
import { useState } from "react";
import { useBrowserToday } from "@/contexts/browserTodayContext";

export function CardsCalendarScreen() {
  const today = useBrowserToday();
  return <CartoesScreen referenceDay={today} />;
}

export default function CartoesScreen({ referenceDay }: { referenceDay?: string | null }) {
  const { openNewCard } = useCardModals();

  const {
    privacyMode,
    userId,
    activeCards: active,
    archivedCards: archived,
    accounts,
    categories,
    isLoading,
    error,
    invoiceError,
    summary,
    selectedCardId,
    selectedCard,
    invoiceDetails,
    isInvoiceLoading,
    viewDateFormatted,
    viewDate,
    selectCard,
    closeCardDetails,
    changeMonth,
    deleteCard,
    setArchived,
    updateCardLimit,
    refreshAll,
    canGoBack,
    canGoForward,
  } = useCards();

  const [isTransactionOpen, setIsTransactionOpen] = useState(false);
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [transactionToDelete, setTransactionToDelete] = useState<string | null>(
    null,
  );
  const toast = useToast();
  const [action, setAction] = useState<"archive" | "restore" | "delete" | null>(null);
  const deleting = action === "delete";
  const archiving = action === "archive";
  const verb = deleting ? "Excluir" : archiving ? "Arquivar" : "Reativar";
  const [isReorderOpen, setIsReorderOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-bg-base">
        <Loader2 className="animate-spin text-emerald-500 w-8 h-8" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-base text-text-main pb-20 font-sans">
      {/* HEADER */}
      <header className="sticky top-0 z-30 bg-bg-base/90 backdrop-blur-md py-6 border-b border-border-divider transition-all">
        <div className="px-6 md:px-8 max-w-5xl mx-auto flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight">Carteira</h1>
            <p className="text-text-muted text-sm hidden md:block mt-0.5">
              Gestão de crédito e faturas.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {active.length > 1 && (
              <button
                onClick={() => setIsReorderOpen(true)}
                className="p-2.5 md:px-4 md:py-2.5 flex items-center justify-center gap-2 bg-bg-surface hover:bg-bg-surface-hover border border-border-divider text-text-main rounded-xl font-bold text-sm transition shadow-sm cursor-pointer"
                title="Organizar Cartões"
              >
                <ArrowUpDown size={18} />
                <span className="hidden lg:inline">Organizar</span>
              </button>
            )}
            {active.length > 0 && (
              <button
                onClick={() => setIsTransactionOpen(true)}
                className="p-2.5 md:px-4 md:py-2.5 flex items-center justify-center gap-2 bg-bg-surface hover:bg-bg-surface-hover border border-border-divider text-text-main rounded-xl font-bold text-sm transition shadow-sm cursor-pointer"
                title="Lançar Compra"
              >
                <Receipt size={18} />
                <span className="hidden md:inline">Lançar Compra</span>
              </button>
            )}
            <button
              onClick={openNewCard}
              className="p-2.5 md:px-4 md:py-2.5 flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold text-sm transition shadow-lg shadow-emerald-900/20 active:scale-95 cursor-pointer"
              title="Novo Cartão"
            >
              <Plus size={18} />
              <span className="hidden md:inline">Novo Cartão</span>
            </button>
          </div>
        </div>
      </header>

      {/* CONTEÚDO */}
      <main className="px-6 md:px-8 max-w-5xl mx-auto mt-6">
        {error ? <DataLoadError onRetry={() => refreshAll().catch(() => undefined)} /> : <>
        {/* RESUMO */}
        <CardsSummary
          loading={isLoading}
          totalLimit={summary.totalLimit}
          totalInvoice={summary.totalInvoice}
          available={summary.available}
        />

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-text-muted uppercase tracking-wider">
            Cartões Ativos
          </h2>
          <ArchiveLink count={archived.length} />
          {archived.length > 0 && (
            <ArchivedInvoices cards={archived} onSelect={selectCard} privacyMode={privacyMode} />
          )}
        </div>

        {/* GRID DE CARTÕES */}
        {active.length === 0 ? (
          <div className="text-center py-20 flex flex-col items-center border-2 border-dashed border-zinc-900 rounded-3xl bg-bg-base/50">
            <div className="w-16 h-16 bg-bg-surface rounded-full flex items-center justify-center mb-4">
              <CreditCard className="w-8 h-8 text-zinc-700" />
            </div>
            <p className="text-text-muted font-medium">
              {archived.length ? "Nenhum cartão ativo." : "Nenhum cartão cadastrado."}
            </p>
            <p className="text-text-muted text-sm mt-1">
              {archived.length ? "Reative um cartão em Itens arquivados ou adicione outro." : "Adicione seu primeiro cartão para controlar faturas."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] items-start gap-6">
            {active.map((cartao) => (
              <CreditCardItem
                key={cartao.id}
                card={cartao}
                onClick={selectCard}
              />
            ))}
          </div>
        )}

        </>}
      </main>

      {/* MODAL DETALHES */}
      <InvoiceDetails
        accounts={accounts}
        privacyMode={privacyMode}
        referenceDay={referenceDay}
        isOpen={!!selectedCardId}
        onClose={closeCardDetails}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        card={selectedCard}
        invoiceData={invoiceDetails}
        isLoadingInvoice={isInvoiceLoading}
        invoiceError={invoiceError}
        onRetry={() => refreshAll().catch(() => undefined)}
        viewDateFormatted={viewDateFormatted}
        onChangeMonth={changeMonth}
        onPay={() => setIsPayModalOpen(true)}
        categories={categories}
        onUpdateTransaction={async (id, data) => {
          await cardService.updateTransaction(id, data);
          await refreshAll();
        }}
        onDeleteTransaction={async (id) => setTransactionToDelete(id)}
        onArchive={() => setAction(selectedCard?.archived ? "restore" : "archive")}
        onDelete={() => setAction("delete")}
        onUpdateLimit={(limit) => updateCardLimit(selectedCardId!, limit)}
      />

      {/* MODAIS DE AÇÃO */}

      <NewCardTransactionModal
        isOpen={isTransactionOpen}
        onClose={() => setIsTransactionOpen(false)}
        onSuccess={() => {
          // This notification does not await reconciliation; read errors stay in the views.
          void refreshAll().catch(() => undefined);
        }}
        categories={categories}
        defaultCardId={selectedCardId || undefined}
      />

      {selectedCard && (
        <PayInvoiceModal
          privacyMode={privacyMode}
          ownerId={userId}
          isOpen={isPayModalOpen}
          onClose={() => setIsPayModalOpen(false)}
          onSuccess={refreshAll}
          cardId={selectedCard.id}
          cardName={selectedCard.name}
          accounts={accounts}
          currentInvoiceValue={invoiceDetails?.payableAmount ?? null}
          originalConsumption={invoiceDetails?.totalAmount ?? null}
          creditBalance={selectedCard.creditBalance}
          month={viewDate.getMonth() + 1}
          year={viewDate.getFullYear()}
        />
      )}

      {/* Modal: Excluir Compra */}
      <ConfirmationModal
        isOpen={!!transactionToDelete}
        onClose={() => setTransactionToDelete(null)}
        title="Excluir Compra"
        message="Tem certeza que deseja excluir esta compra? Se for uma compra parcelada, todas as parcelas futuras vinculadas a ela também serão excluídas e seu limite será recalculado."
        confirmText="Excluir"
        confirmColor="bg-rose-600 hover:bg-rose-700 text-text-main"
        onConfirm={async () => {
          if (transactionToDelete) {
            await cardService.deleteTransaction(transactionToDelete);
            void refreshAll().catch(() => undefined);
            setTransactionToDelete(null);
          }
        }}
      />

      <ConfirmationModal
        isOpen={!!action && !!selectedCard}
        blockCloseWhileSaving
        onClose={() => setAction(null)}
        title={`${verb} ${selectedCard?.name ?? "cartão"}?`}
        message={deleting
          ? "Só é possível excluir cartões sem histórico ou vínculos. Para manter as faturas, arquive o cartão."
          : archiving
            ? "O cartão sai das novas compras. Você ainda pode consultar e pagar faturas ou reativá-lo."
            : "O cartão volta a aparecer nas opções de compra."}
        confirmText={verb}
        confirmColor={deleting ? "bg-rose-600 hover:bg-rose-700 text-white" : undefined}
        onConfirm={async () => {
          if (!selectedCard || !action) return;
          try {
            if (deleting) await deleteCard(selectedCard.id);
            else await setArchived(selectedCard.id, archiving);
            toast.success(deleting ? "Cartão excluído." : archiving ? "Cartão arquivado. Para reativar, acesse Configurações → Itens arquivados." : "Cartão reativado.");
          } catch (error) {
            toast.error(error instanceof ApiError && error.status === 400
              ? error.message : "Não foi possível confirmar a alteração. Confira a lista de cartões.");
          } finally {
            setAction(null);
          }
        }}
      />

      <ReorderModal
        isOpen={isReorderOpen}
        onClose={() => setIsReorderOpen(false)}
        title="Organizar Cartões"
        items={active}
        onSave={async (ids) => {
          await cardService.reorder([...ids, ...archived.map(card => card.id)]);
          void refreshAll().catch(() => undefined);
        }}
        renderItem={(card) => (
          <div className="flex items-center gap-3">
            <div className="p-2 bg-bg-surface-hover rounded-lg text-text-muted">
              <CreditCard size={16} style={{ color: card.color }} />
            </div>
            <div>
              <p className="font-bold text-sm text-text-main truncate leading-tight">
                {card.name}
              </p>
              <p className="text-[10px] text-text-muted tracking-widest mt-0.5">
                •••• {card.last4Digits}
              </p>
            </div>
          </div>
        )}
      />
    </div>
  );
}
