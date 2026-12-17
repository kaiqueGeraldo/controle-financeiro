import type { ReportingCoverage } from "@/types";
import { formatCurrency } from "@/utils/format";

export function formatObservedMoney(value: string) {
  const [integer, fraction = ""] = value.split(".");
  return `R$ ${integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${fraction.padEnd(2, "0")}`;
}

export function reportAmount(total: number | null | undefined, observed?: string | null) {
  if (total != null) return formatCurrency(total);
  return observed != null ? formatObservedMoney(observed) : "—";
}

export function CoverageLabel({ coverage }: { coverage?: ReportingCoverage }) {
  if (!coverage || coverage.state === "COMPLETE") return null;
  const labels = {
    PARTIAL: "Parcial",
    UNAVAILABLE: "Sem cobertura",
    UNKNOWN_ORIGIN: "Origem desconhecida",
    OUT_OF_RANGE: "Fora da faixa",
  };
  return <span className="ml-2 text-xs font-medium normal-case text-amber-500">{labels[coverage.state]}</span>;
}
