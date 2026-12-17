"use client";

import { NewPlanModal } from "@/components/forms/newPlanModal";
import { ConfirmationModal } from "@/components/modals/confirmModal";
import { usePlanningModalState } from "@/contexts/modals/planningModalContext";
import { usePlanningContext } from "@/contexts/planningContext";
import { useToast } from "@/contexts/toastContext";
import { planningService } from "@/services/planningService";
import { shiftMonth } from "@/utils/date";
import { getErrorMessage } from "@/utils/errors";

export function PlanningModalManager() {
  const modals = usePlanningModalState();
  const { refreshPlanning, dateRef } = usePlanningContext();
  const copy = modals.copyPlanningData;
  const target = copy && new Date(copy.year, copy.month - 1, 1);
  const monthLabel = (date: Date) => date.toLocaleDateString("pt-BR", {month: "long", year: "numeric"});
  const toast = useToast();

  return (
    <>
      <NewPlanModal
        period={dateRef}
        isOpen={modals.isNewPlanOpen}
        onClose={modals.closeNewPlan}
        onSuccess={refreshPlanning}
      />

      <ConfirmationModal
        blockCloseWhileSaving
        isOpen={!!modals.planItemToDeleteId}
        onClose={modals.closeDeletePlanItem}
        title="Excluir Planejamento"
        message="Deseja remover este item da sua previsão?"
        onConfirm={async () => {
          if (modals.planItemToDeleteId) {
            await planningService.delete(modals.planItemToDeleteId);
            refreshPlanning();
            modals.closeDeletePlanItem();
          }
        }}
      />

      <ConfirmationModal
        blockCloseWhileSaving
        isOpen={!!modals.copyPlanningData}
        onClose={modals.closeCopyPlanning}
        title="Copiar Mês Anterior"
        message={target ? `Copiar de ${monthLabel(shiftMonth(target, -1))} para ${monthLabel(target)}? O destino precisa estar sem itens manuais. Faturas ficam de fora e a receita já definida é mantida.` : ""}
        confirmText="Sim, Copiar"
        onConfirm={async () => {
          if (modals.copyPlanningData) {
            try {
              await planningService.copyFromPrevious(
                modals.copyPlanningData.month,
                modals.copyPlanningData.year
              );
              refreshPlanning();
              modals.closeCopyPlanning();
            } catch (error: unknown) {
              toast.error(getErrorMessage(error, "Erro ao copiar planejamento."));
            }
          }
        }}
      />
    </>
  );
}
