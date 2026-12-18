import { useUser } from "@/hooks/useUser";
import { CoverageLabel, reportAmount } from "@/components/ui/reportingCoverage";
import { PrivacyBlur } from "@/components/ui/privacyBlur";
import { TrendingUp } from "lucide-react";

interface MonthlyFlowCardProps {
 coverage?:import("@/types").ReportingCoverage; observed?:import("@/types").ObservedTotals;
  balance?: number | null;
  despesas: number | null;
  receitas: number | null;
  percentual: number | null;
  investmentResult?: number | null;
}

export function MonthlyFlowCard({ despesas, receitas, percentual, investmentResult, coverage, balance, observed }: MonthlyFlowCardProps) {
  const { user } = useUser();
  return (
    <div className="bg-bg-surface border border-border-divider rounded-2xl p-6 flex flex-col justify-between shadow-sm hover:border-border-divider transition-colors relative overflow-hidden group">
      <div className="absolute -top-4 -right-4 p-6 opacity-5 group-hover:opacity-10 transition-opacity">
        <TrendingUp className="w-28 h-28" />
      </div>

      <div className="flex justify-between items-start mb-4 relative z-10">
        <div className="p-3 bg-blue-500/10 rounded-xl">
          <TrendingUp className="w-6 h-6 text-blue-500" />
        </div>
      </div>
      <div className="relative z-10">
        <span className="text-text-muted text-xs font-bold uppercase tracking-wider">
          Resultado registrado no mês<CoverageLabel coverage={coverage} />
        </span>

        <PrivacyBlur className="block text-3xl font-bold">{reportAmount(balance, observed?.balance)}</PrivacyBlur>
        {!user?.privacyMode && percentual !== null && <div className="mt-4 mb-2 h-3 w-full bg-bg-surface-hover rounded-full overflow-hidden border border-border-divider">
          <div
            className={`h-full rounded-full origin-left motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out ${
              percentual > 100 ? "bg-rose-500" : "bg-linear-to-r from-emerald-600 to-emerald-400"
            }`}
            style={{ transform: `scaleX(${Math.max(0, Math.min(percentual, 100)) / 100})` }}
          />
        </div>}

        <div className="flex flex-wrap gap-3 justify-between text-[10px] mt-2 font-bold uppercase tracking-wider [overflow-wrap:anywhere]">
          <span className="text-text-muted">
            Consumo e encargos <b className="text-rose-400"><PrivacyBlur>{reportAmount(despesas, observed?.expense)}</PrivacyBlur></b>
          </span>
          <span className="text-text-muted">
            Receitas realizadas <b className="text-emerald-500"><PrivacyBlur>{reportAmount(receitas, observed?.income)}</PrivacyBlur></b>
          </span>
          {investmentResult !== undefined && (
            <span className="text-text-muted">
              Resultado realizado de investimentos
              <PrivacyBlur>{reportAmount(investmentResult, observed?.investmentResult)}</PrivacyBlur>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
