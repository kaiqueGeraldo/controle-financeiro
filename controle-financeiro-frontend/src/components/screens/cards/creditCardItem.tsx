import { PrivacyBlur } from "@/components/ui/privacyBlur";
import { useUser } from "@/hooks/useUser";
import { CreditCard } from "@/services/cardService";
import { cardLimitMetrics } from "@/utils/cardLimitMetrics";
import { formatCurrency } from "@/utils/format";
import { useId } from "react";

export function getCardStyle(name: string, defaultColor: string) {
  const n = name.toLowerCase();
  const branded = n.includes("mercado") ? "#008cc9" : n.includes("nubank") ? "#8315d5"
    : n.includes("rico") ? "#e9570b" : n.includes("c6") ? "#40434e"
    : null;
  const tone = /^#[a-f0-9]{3}([a-f0-9]{3})?$/i.test(defaultColor) ? defaultColor : "#344960";

  const base = branded ?? `color-mix(in srgb, ${tone} 56%, #111422)`;
  return {
    backgroundImage: `linear-gradient(116deg, rgba(7,8,19,.46), rgba(7,8,19,.1) 58%, rgba(7,8,19,.34)), linear-gradient(148deg, ${base} 0%, color-mix(in srgb, ${base} 78%, #0c0b25) 42%, #090a18 108%)`,
  };
}

const engraving = Array.from({ length: 23 }, (_, i) =>
  `M${80 + i * 5} 210 C${227 + i * 4} 144 ${152 + i * 6} ${32 + i * 4} 332 ${-8 + i * 6}`
).join(" ");

function CardChip() {
  const metal = useId();
  return (
    <svg aria-hidden="true" viewBox="0 0 80 38" className="shrink-0 w-[27%] max-w-20">
      <defs>
        <linearGradient id={metal} x2="1" y2=".6">
          <stop stopColor="#c3a15e"/><stop offset=".32" stopColor="#fff1ba"/>
          <stop offset=".68" stopColor="#c49750"/><stop offset="1" stopColor="#f9dfa4"/>
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="46" height="36" rx="6" fill={`url(#${metal})`} stroke="#fff3c8" strokeOpacity=".65"/>
      <path d="M1 13h14m-14 12h14m18-12h14M33 25h14M10 1l8 8m20-8-8 8M10 37l8-8m20 8-8-8M20 9h8q5 0 5 6v8q0 6-5 6h-8q-5 0-5-6v-8q0-6 5-6Z"
        fill="none" stroke="#65451b" strokeOpacity=".72"/>
      <path d="M57 15q2 4 0 8m5-11q4 7 0 14m5-17q6 10 0 20m5-23q8 13 0 26"
        stroke="white" strokeOpacity=".88" strokeWidth="2.2" strokeLinecap="round" fill="none"/>
    </svg>
  );
}

function Network({ brand }: { brand: CreditCard["brand"] }) {
  return brand === "MASTERCARD" ? (
    <svg role="img" aria-label="Mastercard" viewBox="0 0 51 32" className="w-[19%] max-w-14 shrink-0">
      <circle cx="16" cy="16" r="16" fill="#eb001b"/>
      <circle cx="35" cy="16" r="16" fill="#ffad00"/>
      <path d="M25.5 3.13a16 16 0 0 1 0 25.74 16 16 0 0 1 0-25.74" fill="#ff6200"/>
    </svg>
  ) : (
    <span className="text-2xl font-black italic leading-none tracking-tighter">VISA</span>
  );
}

interface CreditCardItemProps {
  card: CreditCard;
  onClick: (card: CreditCard) => void;
}

export function CreditCardItem({ card, onClick }: CreditCardItemProps) {
  const { user } = useUser();
  const styles = getCardStyle(card.name, card.color || "#333");
  const { available, percentage: percentual } = cardLimitMetrics(card);

  return (
    <button
      type="button"
      onClick={() => onClick(card)}
      disabled={user?.privacyMode}
      aria-label={`Ver fatura de ${card.name}, final ${card.last4Digits}`}
      className="group [container-type:inline-size] w-full max-w-[24rem] appearance-none rounded-2xl text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-500 disabled:cursor-default"
    >
      <span style={styles}
        className="relative isolate flex min-h-[63.05cqw] w-full flex-col justify-between gap-2 overflow-hidden rounded-[1.2rem] p-[7%] text-white shadow-[inset_0_1px_1px_#ffffff50,inset_0_0_0_1px_#ffffff24,0_10px_20px_-10px_#0008] motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-[:enabled:hover]:-translate-y-1 motion-safe:group-active:scale-[.99]">
        <span aria-hidden className="pointer-events-none absolute inset-0 -z-10"
          style={{ background: "radial-gradient(ellipse at 85% -30%, #ffffff4a, transparent 60%), linear-gradient(124deg, #fff1, transparent 33%, #fff1 58%, transparent 65%)" }} />
        <svg aria-hidden viewBox="0 0 320 202" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 -z-10 size-full" fill="none" stroke="white" strokeOpacity=".19" strokeWidth=".6">
          <path d={engraving} />
        </svg>
        <span className="text-lg font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{card.name}</span>
        <CardChip />
        <span className="flex items-end justify-between gap-2">
          <span className="flex flex-col gap-1.5">
            <span className="font-mono text-lg leading-none tracking-[.12em] drop-shadow-sm">•••• {card.last4Digits}</span>
            <span className="text-[11px] font-medium text-white/85">Vence dia {card.dueDay}</span>
          </span>
          <Network brand={card.brand} />
        </span>
      </span>

      <span className="mt-4 block px-1">
        <span className="mb-2.5 flex flex-wrap items-end justify-between gap-2 [overflow-wrap:anywhere]">
          <span>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">Fatura Atual</span>
            <PrivacyBlur className="text-base font-bold tabular-nums text-text-main">{formatCurrency(card.currentInvoiceValue)}</PrivacyBlur>
          </span>
          <span className="ml-auto text-right">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">Disponível</span>
            <PrivacyBlur className={`justify-end text-sm font-semibold tabular-nums ${available === null ? "text-text-muted" : available < 0 ? "text-rose-500" : "text-emerald-500"}`}>
              {available === null ? "Indisponível" : formatCurrency(available)}
            </PrivacyBlur>
          </span>
        </span>

        {/* Barra de Limite */}
        <span className="block h-1.5 w-full bg-bg-surface-hover rounded-full overflow-hidden"
          role="meter" aria-label="Limite comprometido" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={user?.privacyMode ? undefined : percentual ?? undefined}
          aria-valuetext={user?.privacyMode ? "Valor oculto" : percentual === null ? "Indisponível" : undefined}>
          <span
            style={{ width: `${user?.privacyMode ? 0 : percentual ?? 0}%` }}
            className={`block h-full rounded-full ${percentual !== null && percentual > 90 ? "bg-rose-500" : "bg-emerald-500"}`}
          />
        </span>
      </span>
    </button>
  );
}
