import { ExpandablePanel } from "@/components/ui/expandablePanel";
import { PrivacyBlur } from "@/components/ui/privacyBlur";
import type { CreditCard } from "@/services/cardService";
import { formatCurrency } from "@/utils/format";
import { ChevronDown, ChevronRight, CreditCard as CardIcon } from "lucide-react";
import { useRef, useState } from "react";

export function ArchivedInvoices({ cards, onSelect, privacyMode }: {
  cards: CreditCard[];
  onSelect: (card: CreditCard) => void;
  privacyMode: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  return (
    <div className="w-full rounded-xl border border-border-divider bg-bg-surface/50 text-sm"
      onKeyDown={event => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          trigger.current?.focus();
        }
      }}>
      <button type="button" ref={trigger} aria-expanded={open} aria-controls="faturas-arquivadas"
        onClick={() => setOpen(value => !value)}
        className="flex w-full items-center gap-2 rounded-xl px-4 py-3 text-left font-medium text-text-muted hover:text-text-main focus-visible:outline-2 focus-visible:outline-emerald-500 motion-safe:transition-colors">
        Consultar ou pagar faturas de cartões arquivados
        <ChevronDown size={17} aria-hidden className={`ml-auto shrink-0 motion-safe:transition-transform motion-safe:duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      <ExpandablePanel id="faturas-arquivadas" open={open}>
        <ul className="divide-y divide-border-divider border-t border-border-divider">
          {cards.map(card => (
            <li key={card.id}>
              <button type="button" disabled={privacyMode} onClick={() => onSelect(card)}
                className="flex w-full items-center gap-3 rounded-xl p-3 text-left enabled:hover:bg-bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-500 motion-safe:transition-colors">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-bg-surface-hover text-text-muted">
                  <CardIcon size={18} aria-hidden />
                </span>
                <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]">
                  <span>{card.name} · final {card.last4Digits}</span>
                  <PrivacyBlur className="font-semibold tabular-nums">{formatCurrency(card.currentInvoiceValue)}</PrivacyBlur>
                </span>
                <ChevronRight size={16} aria-hidden className="shrink-0 text-text-muted" />
              </button>
            </li>
          ))}
        </ul>
      </ExpandablePanel>
    </div>
  );
}
