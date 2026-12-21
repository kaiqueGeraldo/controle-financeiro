import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Account } from "@/types";
import { ChevronDown, Filter } from "lucide-react";

const types = ["todos", "INCOME", "EXPENSE", "TRANSFER", "RECEIVABLE"] as const;
type FilterType = (typeof types)[number];

interface ExtractFiltersProps {
  accounts: Account[];
  filterAccountId: string;
  setFilterAccountId: (id: string) => void;
  filterType: FilterType;
  setFilterType: (type: FilterType) => void;
}

export function ExtractFilters({
  accounts,
  filterAccountId,
  setFilterAccountId,
  filterType,
  setFilterType,
}: ExtractFiltersProps) {
  
  const selectedAccountName = filterAccountId === "todas" 
    ? "Todas as Contas" 
    : accounts.find(a => a.id === filterAccountId)?.name || "Conta selecionada";

  return (
    <div className="flex flex-col md:flex-row gap-3 items-center justify-between w-full">
      
      {/* Filtro de Tipo */}
      <div className="w-full rounded-xl border border-border-divider bg-bg-surface p-1 md:max-w-md md:flex-1">
        <div className="relative grid grid-cols-5">
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 left-0 w-1/5 rounded-lg shadow-sm motion-safe:transition-[transform,background-color] motion-safe:duration-150 motion-safe:ease-out ${
              (filterType === "INCOME" || filterType === "RECEIVABLE") ? "bg-emerald-500/10" :
              filterType === "EXPENSE" ? "bg-rose-500/10" : "bg-bg-surface-hover"
            }`}
            style={{ transform: `translateX(${types.indexOf(filterType) * 100}%)` }}
          />
          {types.map(type => (
            <button
              key={type}
              type="button"
              aria-pressed={filterType === type}
              aria-label={type === "TRANSFER" ? "Transferências" : undefined}
              onClick={() => setFilterType(type)}
              className={`relative min-w-0 cursor-pointer rounded-lg py-2 text-[11px] font-medium sm:text-sm ${
                filterType !== type ? "text-text-muted hover:text-text-main" :
                (type === "INCOME" || type === "RECEIVABLE") ? "text-emerald-500" :
                type === "EXPENSE" ? "text-rose-500" : "text-text-main"
              }`}
            >
              {type === "RECEIVABLE" ? "A receber" : type === "todos" ? "Tudo" : type === "INCOME" ? "Entradas" : type === "TRANSFER" ? "Transf." : "Saídas"}
            </button>
          ))}
        </div>
      </div>

      {/* Dropdown de Conta */}
      <DropdownMenu>
        <DropdownMenuTrigger className="w-full min-w-0 md:w-auto md:min-w-64 focus-visible:outline-2 focus-visible:outline-emerald-500 group">
          <div className="relative w-full bg-bg-surface border border-border-divider group-hover:border-border-divider group-hover:bg-bg-surface-hover/50 transition-all text-text-main text-sm rounded-xl pl-9 pr-4 py-2.5 flex items-center justify-between cursor-pointer">
            <Filter className="absolute left-3 w-4 h-4 text-text-muted" />
            <span className="min-w-0 text-left [overflow-wrap:anywhere]">{selectedAccountName}</span>
            <ChevronDown className="w-4 h-4 shrink-0 text-text-muted ml-2 group-data-[state=open]:rotate-180 transition-transform" />
          </div>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) bg-bg-surface border border-border-divider text-text-main z-50">
          <DropdownMenuItem 
            onClick={() => setFilterAccountId("todas")}
            className="cursor-pointer focus:bg-bg-surface-hover focus:text-text-main py-2.5"
          >
            Todas as Contas
          </DropdownMenuItem>
          {accounts.map((acc) => (
            <DropdownMenuItem
              key={acc.id}
              onClick={() => setFilterAccountId(acc.id)}
              className="cursor-pointer focus:bg-bg-surface-hover focus:text-text-main flex items-center justify-between py-2.5"
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{acc.name}</span>
              {filterAccountId === acc.id && <div className="w-1.5 h-1.5 shrink-0 rounded-full bg-emerald-500" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
