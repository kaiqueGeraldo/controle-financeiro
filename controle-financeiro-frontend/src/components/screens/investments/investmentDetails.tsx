import { investmentPosition } from "@/utils/investmentPosition";
import { normalizeInvestmentHistory } from "@/services/temporal";
import { Investment, InvestTransaction } from "@/types";
import { formatCurrency } from "@/utils/format";
import { investmentLabel } from "@/utils/investmentLabel";
import { formatCalendarDate } from "@/utils/date";
import { DialogLayer, dialogPanel } from "@/components/ui/dialogMotion";
import { AnimatePresence, motion } from "framer-motion";
import { History, Loader2, Plus, RefreshCw, Trash2, X } from "lucide-react";
import React from "react";
import { BadgeTipo, getAssetColor, getAssetIcon } from "./investmentItem";
import {InvestmentCorrections} from "./investmentCorrections";
import { useDialogFocus } from "@/hooks/useDialogFocus";

const unitPrice = new Intl.NumberFormat("pt-BR", {
  style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 8,
});

interface InvestmentDetailsProps {
  isOpen: boolean;
  asset: Investment | undefined;
  history: InvestTransaction[];
  isHistoryLoading: boolean;
  onClose: () => void;
  onOperation: (asset: Investment) => void;
  onDeleteAsset: (id: string) => void;
  onDeleteHistory: (id: string) => void;
}

export function InvestmentDetails({
  isOpen,
  asset,
  history,
  isHistoryLoading,
  onClose,
  onOperation,
  onDeleteAsset,
  onDeleteHistory,
}: InvestmentDetailsProps) {
  const dialogRef = useDialogFocus(isOpen && !!asset, onClose);
  if (!asset) return <AnimatePresence />;

  const { value: saldoAtual, cost: custoTotal, change: variacao, percentage: variacaoPerc } = investmentPosition(asset);
  const isPositivo = variacao !== null && variacao >= 0;

  return (
    <AnimatePresence>
      {isOpen && (
        <DialogLayer className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop (Fade) */}
          <div
            onClick={onClose}
            className="absolute inset-0 bg-bg-base/80 cursor-pointer"
          />

          {/* Detalhes */}
          <motion.div
            variants={dialogPanel}
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Detalhes do investimento ${investmentLabel(asset)}`}
            tabIndex={-1}
            className="w-full max-w-lg bg-bg-surface border border-border-divider rounded-3xl overflow-y-auto overscroll-contain custom-scroll shadow-2xl relative max-h-[90dvh] z-10"
          >
            <div className="absolute top-4 right-4 flex gap-2 z-20">
              <button
                onClick={() => onDeleteAsset(asset.id)}
                className="p-2 bg-rose-500/20 hover:bg-rose-500/40 rounded-full text-rose-500 transition cursor-pointer"
                title="Excluir Ativo"
              >
                <Trash2 size={16} />
              </button>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                type="button"
                data-dialog-close
                aria-label="Fechar detalhe do investimento"
                className="p-2 bg-black/20 hover:bg-black/40 rounded-full text-text-main transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Header */}
            <div className="p-5 sm:p-8 sm:pb-6 border-b border-border-divider bg-bg-surface [overflow-wrap:anywhere]">
              <div className="flex gap-3 sm:gap-5 mb-6">
                <div
                  className={`w-11 h-11 sm:w-16 sm:h-16 shrink-0 rounded-2xl flex items-center justify-center border ${getAssetColor(asset.type)}`}
                >
                  {React.cloneElement(
                    getAssetIcon(asset.type) as React.ReactElement<{size?: number}>,
                    { size: 32 },
                  )}
                </div>
                <div className="min-w-0">
                  <div className="min-h-8 pr-20"><BadgeTipo tipo={asset.type} /></div>
                  <h3
                    title={investmentLabel(asset)}
                    className="text-3xl font-bold text-text-main leading-tight mt-1 [overflow-wrap:anywhere]"
                  >
                    {investmentLabel(asset)}
                  </h3>
                  {asset.ticker?.trim() && <p className="text-text-muted text-sm [overflow-wrap:anywhere]">{asset.name}</p>}
                </div>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
                <div className="bg-bg-base/50 p-3 rounded-xl border border-border-divider/50">
                  <p className="text-text-muted text-[10px] uppercase font-bold">
                    Posição avaliada
                  </p>
                  <p className="text-xl sm:text-base font-bold text-text-main">
                    {saldoAtual === null ? "Indisponível" : formatCurrency(saldoAtual)}
                  </p>
                </div>

                {asset.type === "FIXED_INCOME" ? (
                  <div className="bg-bg-base/50 p-3 rounded-xl border border-border-divider/50">
                    <p className="text-text-muted text-[10px] uppercase font-bold">
                      Custo da posição
                    </p>
                    <p className="text-lg sm:text-base font-medium text-text-main">
                      {custoTotal === null ? "Indisponível" : formatCurrency(custoTotal)}
                    </p>
                  </div>
                ) : (
                  <div
                    className={`bg-bg-base/50 p-3 rounded-xl border ${variacaoPerc === null ? "border-border-divider" : isPositivo ? "border-emerald-500/20" : "border-rose-500/20"}`}
                  >
                    <p className="text-text-muted text-[10px] uppercase font-bold">
                      Variação sobre o custo
                    </p>
                    <p
                      className={`text-xl font-bold ${variacaoPerc === null ? "text-text-muted" : isPositivo ? "text-emerald-400" : "text-rose-400"}`}
                    >
                      {variacaoPerc !== null && isPositivo ? "+" : ""}
                      {variacaoPerc === null ? "Indisponível" : `${variacaoPerc.toFixed(2)}%`}
                    </p>
                  </div>
                )}

                {asset.type !== "FIXED_INCOME" && (
                  <>
                    <div className="bg-bg-base/50 p-3 rounded-xl border border-border-divider/50">
                      <p className="text-text-muted text-[10px] uppercase font-bold">
                        Preço Médio
                      </p>
                      <p className="text-text-main font-medium [overflow-wrap:anywhere]">
                        {asset.averagePrice == null ? "Indisponível" : unitPrice.format(asset.averagePrice)}
                      </p>
                    </div>
                    <div className="bg-bg-base/50 p-3 rounded-xl border border-border-divider/50">
                      <p className="text-text-muted text-[10px] uppercase font-bold">
                        Preço unitário
                      </p>
                      <p className="text-text-main font-medium [overflow-wrap:anywhere]">
                        {asset.currentPrice == null ? "Indisponível" : unitPrice.format(asset.currentPrice)}
                      </p>
                    </div>
                  </>
                )}
              </div>

              <p className="text-xs text-text-muted mb-4 break-words">
                Avaliação: {asset.valuationDate ? formatCalendarDate(asset.valuationDate) : "data indisponível"}
                {" · "}{asset.valuationSource === "USER_PROVIDED" ? "Avaliação manual" : asset.valuationSource || "origem desconhecida"}
                {asset.valuationBasis === "TOTAL" && " · Total informado"}
                {asset.valuationBasis === "TOTAL" && asset.type !== "FIXED_INCOME" && asset.currentPrice != null && " · Preço unitário aproximado"}
              </p>
              {/* Actions */}
              <div className="flex gap-3">
                {asset.type === "FIXED_INCOME" ? (
                  <button
                    onClick={() => onOperation(asset)}
                    className="flex-1 flex items-center justify-center gap-2 bg-bg-surface-hover hover:bg-bg-button-hover text-text-main py-3 rounded-xl font-bold text-sm transition cursor-pointer"
                  >
                    <RefreshCw size={16} /> Atualizar Saldo
                  </button>
                ) : (
                  <button
                    onClick={() => onOperation(asset)}
                    className="flex-1 flex items-center justify-center gap-2 bg-bg-surface-hover hover:bg-zinc-700 text-text-main py-3 rounded-xl font-bold text-sm transition cursor-pointer"
                  >
                    Vender / Resgatar
                  </button>
                )}

                <button
                  onClick={() => onOperation(asset)}
                  className="flex-1 flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white py-3 rounded-xl font-bold text-sm shadow-lg shadow-emerald-900/20 transition cursor-pointer"
                >
                  <Plus size={18} /> Aportar
                </button>
              </div>
            </div>

            {/* Histórico Scrollable */}
            <div
              className="bg-bg-base p-6"
            >
              <div className="flex items-center gap-2 mb-4 text-text-muted">
                <History size={14} />
                <h4 className="text-xs font-bold uppercase tracking-wider">
                  Histórico de Movimentações
                </h4>
              </div>

              <div className="space-y-3">
                {isHistoryLoading ? (
                  <div className="flex justify-center py-4">
                    <Loader2 className="animate-spin text-emerald-500" />
                  </div>
                ) : history.length > 0 ? (
                  history.map(normalizeInvestmentHistory).map((transacao) => (
                    <div
                      key={transacao.id}
                      className="flex justify-between items-center p-3 rounded-xl bg-bg-surface/50 border border-border-divider hover:bg-bg-surface transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold border
                                    ${
                                      transacao.type === "BUY"
                                        ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                                        : transacao.type === "SELL"
                                          ? "bg-rose-500/10 text-rose-500 border-rose-500/20"
                                          : "bg-blue-500/10 text-blue-500 border-blue-500/20"
                                    }`}
                        >
                          {transacao.type === "BUY"
                            ? "C"
                            : transacao.type === "SELL"
                              ? "V"
                              : transacao.type === "INTEREST"
                                ? "R"
                                : "D"}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-text-main capitalize leading-none mb-1">
                            {transacao.type === "INTEREST"
                              ? "Rendimento"
                              : transacao.type === "BUY"
                                ? "Compra"
                                : transacao.type === "SELL"
                                  ? "Venda"
                                  : "Dividendo"}
                          </p>
                          <p className="text-[10px] text-text-muted">
                            {transacao.date ? formatCalendarDate(transacao.date) : <span aria-label="Data indisponível">—</span>}
                            {!transacao.date && transacao.legacyDateRaw && <span className="block break-all">Data não informada</span>}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 text-right">
                        <div>
                          <p
                            className={`text-sm font-bold ${transacao.type === "BUY" ? "text-text-main" : "text-emerald-400"}`}
                          >
                            {formatCurrency(transacao.totalValue)}
                          </p>
                          {transacao.type !== "INTEREST" && (
                            <p className="text-[10px] text-text-muted">
                              {transacao.quantity} un. @{" "}
                              {unitPrice.format(transacao.price)}
                            </p>
                          )}
                        </div>
                        <button
                          onClick={() => onDeleteHistory(transacao.id)}
                          className="text-text-muted hover:text-rose-500 p-1 rounded hover:bg-rose-500/10 transition cursor-pointer"
                          title="Compensar operação"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-center text-text-muted text-xs py-4">
                    Nenhum registro encontrado.
                  </p>
                )}
              </div>
              <InvestmentCorrections investmentId={asset.id}/>
            </div>
          </motion.div>
        </DialogLayer>
      )}
    </AnimatePresence>
  );
}
