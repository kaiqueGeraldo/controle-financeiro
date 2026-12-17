import { ExpandablePanel } from "@/components/ui/expandablePanel";
import type { AccountPosition } from "@/types";
import { ArchiveLink } from "@/components/screens/configuracoes/archiveLink";
import { PrivacyBlur } from "@/components/ui/privacyBlur";
import { formatCurrency } from "@/utils/format";
import { formatCalendarDate } from "@/utils/date";
import { monetaryAggregate } from "@/utils/monetaryAggregate";
import { CircleHelp } from "lucide-react";
import { useState } from "react";

export function ArchivedAccountsHelp({ position }: { position: AccountPosition | null }) {
  const [expanded, setOpen] = useState<boolean | null>(null);
  const open = expanded === true;
  const archived = position?.accounts.filter(account => account.isArchived) ?? [];
  const balance = expanded !== null ? monetaryAggregate(archived.map(account => account.balance)) : null;

  return <>
    <div className="flex items-center gap-1">
      <ArchiveLink count={archived.length} />
      {position && (
        <button type="button" aria-label="Sobre as contas arquivadas" aria-expanded={open}
          aria-controls="detalhes-arquivadas" onClick={() => setOpen(value => !value)}
          onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}
          className="grid size-10 place-items-center rounded-full text-text-muted hover:bg-bg-surface-hover hover:text-text-main aria-expanded:bg-emerald-500/10 aria-expanded:text-emerald-500 focus-visible:outline-2 focus-visible:outline-emerald-500 motion-safe:transition-colors">
          <CircleHelp aria-hidden size={18} className={`motion-safe:transition-transform motion-safe:duration-200 ${open ? "scale-110" : ""}`} />
        </button>
      )}
    </div>
    {position && <ExpandablePanel id="detalhes-arquivadas" open={open}>
      {expanded !== null && <div className="w-full space-y-2 rounded-xl border border-border-divider p-4 text-sm text-text-muted [overflow-wrap:anywhere]">
        <p>Em {formatCalendarDate(position.asOfDate)}, os totais acima consideram apenas contas ativas e investimentos avaliados. As contas arquivadas mantêm o saldo e o histórico.</p>
        {archived.length ? <>
          <p>Saldo em contas arquivadas: <PrivacyBlur className="inline-flex">
            {balance === null ? "Total fora da faixa" : formatCurrency(balance)}
          </PrivacyBlur></p>
          <section aria-label="Posição de contas arquivadas" className="space-y-2">
            {archived.map(account => <p key={account.id}>
              {account.name} · Arquivada · <PrivacyBlur className="inline-flex">{formatCurrency(account.balance)}</PrivacyBlur>
            </p>)}
          </section>
        </> : <p>Nenhuma conta arquivada.</p>}
      </div>}
    </ExpandablePanel>}
  </>;
}
