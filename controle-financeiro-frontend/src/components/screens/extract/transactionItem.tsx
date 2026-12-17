import { memo } from "react";
import { compactWallTime, informedTime } from "@/services/temporal";
import { PrivacyBlur } from "@/components/ui/privacyBlur";
import { useUser } from "@/hooks/useUser";
import { Account, Transaction } from "@/types";
import { transactionPresentation } from "./transactionPresentation";
import {
  CircleMinus,
  ArrowDownCircle,
  ArrowUpCircle,
  Building2,
  Clock,
  Landmark,
  PiggyBank,
  Wallet,
} from "lucide-react";

// Helper de Ícones
const getAccountIcon = (type: string) => {
  switch (type) {
    case "CASH":
      return <Wallet size={12} />;
    case "INVESTMENT":
      return <Building2 size={12} />;
    case "SAVINGS":
      return <PiggyBank size={12} />;
    default:
      return <Landmark size={12} />;
  }
};

interface TransactionItemProps {
  item: Transaction;
  accountsById: ReadonlyMap<string, Account>;
  onClick: (id: string) => void;
  isLast: boolean;
}

export const TransactionItem = memo(function TransactionItem({
  item,
  accountsById,
  onClick,
  isLast,
}: TransactionItemProps) {
  const { user } = useUser();
  
  const account = item.accountId ? accountsById.get(item.accountId) : undefined;
  const contaNome =
    account?.name ||
    item.accountName ||
    item.account?.name ||
    "Conta";

  const categoriaNome = 
    item.categoryName || 
    item.category?.name || 
    "Geral";

  const contaTipo =
    account?.type ||
    item.account?.type ||
    "CHECKING";
  const time = informedTime(item);
  const horario = time ? compactWallTime(time) : null;
  const { cash, label, amount, secondary } = transactionPresentation(item);
  const incoming = cash !== null && cash > 0;

  return (
    <div
      role={user?.privacyMode ? undefined : "button"}
      tabIndex={user?.privacyMode ? undefined : 0}
      aria-label={user?.privacyMode ? undefined : `Ver detalhes de ${item.description}`}
      onKeyDown={(event) => {
        if (!user?.privacyMode && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onClick(item.id);
        }
      }}
      onClick={() => !user?.privacyMode && onClick(item.id)}
      className={`
        p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 transition-colors group relative
        ${!isLast ? "border-b border-border-divider/50" : ""}
        ${user?.privacyMode ? "cursor-default" : "cursor-pointer hover:bg-bg-surface-hover/50"}
      `}
    >
      <div className="flex w-full min-w-0 items-center gap-4 sm:flex-1">
        {/* Ícone de Tipo */}
        <div
          className={`
            w-10 h-10 rounded-xl flex items-center justify-center shrink-0
            ${incoming ? "bg-emerald-500/10 text-emerald-500" : "bg-bg-surface-hover text-text-muted"}
          `}
        >
          {!cash ? <CircleMinus size={20} /> : incoming ? (
            <ArrowUpCircle size={20} />
          ) : (
            <ArrowDownCircle size={20} />
          )}
        </div>

        {/* Detalhes */}
        <div className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
          <div className="flex justify-between items-center w-full">
            <span
              className="min-w-0 font-semibold text-text-main pr-2 text-sm md:text-base"
            >
              {item.description}
            </span>
          </div>

          <div className="flex items-center flex-wrap gap-2 text-xs text-text-muted mt-0.5">
            {/* Horário */}
            <span className="flex items-center gap-1 text-text-muted bg-bg-surface px-1.5 py-0.5 rounded border border-border-divider">
              <Clock size={10} /><span aria-label={horario ? "Horário informado" : "Horário não informado"}>{horario ?? "—"}</span>
            </span>

            {/* Categoria */}
            <span>{categoriaNome}</span>
            {label && <span>{label}</span>}

            <div className="flex min-w-0 max-w-full items-center gap-1 text-text-muted [&>svg]:shrink-0">
              <span aria-hidden="true" className="mr-1 h-0.5 w-0.5 shrink-0 rounded-full bg-zinc-600" />
              {getAccountIcon(contaTipo)}
              <span className="min-w-0 [overflow-wrap:anywhere]">{contaNome}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Valor */}
      <div className="flex min-w-0 flex-col items-end [overflow-wrap:anywhere] self-end sm:self-auto max-w-full pl-2 gap-1">
        <span
          className={`font-bold [overflow-wrap:anywhere] text-sm md:text-base ${incoming ? "text-emerald-500" : "text-text-main"}`}
        >
          <PrivacyBlur>
            {amount}
          </PrivacyBlur>
        </span>
        {secondary && <PrivacyBlur className="text-xs text-text-muted">{secondary}</PrivacyBlur>}
      </div>
    </div>
  );
});
