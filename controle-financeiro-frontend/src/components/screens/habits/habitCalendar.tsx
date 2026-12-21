import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Minus, X } from "lucide-react";
import type { Habit, HabitStatus } from "@/types";
import { addCalendarDays, formatCalendarDate } from "@/utils/date";

const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const labels = { COMPLETED: "Feito", SKIPPED: "Pulado", FAILED: "Não realizado", PENDING: "Sem registro" };

function civilDate(value: string | readonly [number, number, number]) {
  return typeof value === "string" ? value : value.map(n => String(n).padStart(2, "0")).join("-");
}

export function HabitCalendar({ habit, today }: { habit: Habit; today: string }) {
  const [offset, setOffset] = useState<number | null>(null);
  const logs = useMemo(() => new Map((habit.logs ?? []).map(log =>
    [civilDate(log.date), log.status] as const)), [habit.logs]);
  const monthly = offset !== null;
  const [year, month] = today.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 + (offset ?? 0), 1));
  const start = monthly ? first.toISOString().slice(0, 10) : addCalendarDays(today, -27);
  const count = monthly ? new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate() : 28;
  const days = Array.from({ length: count }, (_, i) => addCalendarDays(start, i));
  const completed = days.filter(day => day <= today && logs.get(day) === "COMPLETED").length;
  const weekday = new Date(start + "T00:00:00Z").getUTCDay();
  const button = "rounded-lg p-2 hover:bg-bg-button-hover disabled:opacity-30 disabled:cursor-not-allowed";
  return (
    <section className="p-5 bg-bg-base/50" aria-label="Histórico do hábito">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="text-xs font-semibold text-text-muted">Horário de Brasília</span>
        <button type="button" onClick={() => setOffset(monthly ? null : 0)}
          className="text-xs font-semibold rounded-lg px-3 py-2 bg-emerald-500/10 text-emerald-500">
          {monthly ? "Últimos 28 dias" : "Ver por mês"}
        </button>
      </div>
      <div className="flex items-center justify-between gap-1 mb-3">
        {monthly && <button type="button" aria-label="Mês anterior" className={button}
          disabled={first.getUTCFullYear() <= 1000} onClick={() => setOffset(n => (n ?? 0) - 1)}><ChevronLeft size={17}/></button>}
        <h3 aria-live="polite" className="text-sm font-bold text-text-main first-letter:uppercase">
          {monthly ? formatCalendarDate(start, { month: "long", year: "numeric" }) : "Últimos 28 dias"}
          <span className="ml-2 text-xs font-medium text-emerald-500">{completed} {completed === 1 ? "dia feito" : "dias feitos"}</span>
        </h3>
        {monthly && <button type="button" aria-label="Próximo mês" className={button}
          disabled={offset === 0} onClick={() => setOffset(n => Math.min(0, (n ?? 0) + 1))}><ChevronRight size={17}/></button>}
      </div>
      <div className="grid grid-cols-7 gap-1.5 text-center">
        {weekdays.map((_, i) => <span key={i} className="text-xs text-text-muted font-semibold">
          {weekdays[(i + (monthly ? 0 : weekday)) % 7]}
        </span>)}
        {days.map((day, i) => {
          const future = day > today;
          const status = future ? "PENDING" : logs.get(day) ?? "PENDING";
          const colors: Record<HabitStatus, string> = {
            COMPLETED: "bg-emerald-500/15 border-emerald-500/30 text-emerald-500",
            FAILED: "bg-rose-500/15 border-rose-500/30 text-rose-500",
            SKIPPED: "bg-amber-500/15 border-amber-500/30 text-amber-500",
            PENDING: "bg-bg-surface border-border-divider text-text-muted",
          };
          const date = formatCalendarDate(day);
          return <div key={day} role="img" title={date} aria-label={date + " · " + (future ? "Futuro" : labels[status])}
            style={monthly && !i ? { gridColumnStart: weekday + 1 } : undefined}
            aria-current={day === today ? "date" : undefined}
            className={`relative flex items-center justify-center aspect-square text-xs rounded-lg border ${colors[status]} ${future ? "opacity-40" : ""} ${day === today ? "ring-2 ring-emerald-500/60" : ""}`}>
            {monthly && <span>{i + 1}</span>}
            <span className={monthly ? "absolute right-0 bottom-0" : ""}>
              {status === "COMPLETED" && <Check size={monthly ? 10 : 15}/>}
              {status === "FAILED" && <X size={monthly ? 10 : 15}/>}
              {status === "SKIPPED" && <Minus size={monthly ? 10 : 15}/>}
            </span>
          </div>;
        })}
      </div>
    </section>
  );
}
