import { formatGoalPercent, goalProgress, reserveLabel } from "@/utils/goalProgress";
import { PrivacyBlur } from "@/components/ui/privacyBlur";
import { useBrowserToday } from "@/contexts/browserTodayContext";
import { useUser } from "@/hooks/useUser";
import { Goal, GoalType } from "@/types";
import { formatCurrency } from "@/utils/format";
import { formatCalendarDate, isCalendarDatePast } from "@/utils/date";
import type { ReactElement } from "react";
import type { LucideProps } from "lucide-react";
import {
  BookOpen,
  Calendar,
  Car,
  Droplets,
  Home,
  Laptop,
  Plane,
  ShieldAlert,
  Target,
  Trophy,
} from "lucide-react";

// --- HELPERS VISUAIS ---

export const getGoalIcon = (iconName?: string): ReactElement<LucideProps> => {
  switch (iconName) {
    case "ShieldAlert":
      return <ShieldAlert size={20} />;
    case "BookOpen":
      return <BookOpen size={20} />;
    case "Droplets":
      return <Droplets size={20} />;
    case "Laptop":
      return <Laptop size={20} />;
    case "Car":
      return <Car size={20} />;
    case "Home":
      return <Home size={20} />;
    case "Plane":
      return <Plane size={20} />;
    case "Trophy":
      return <Trophy size={20} />;
    default:
      return <Target size={20} />;
  }
};

export const getGoalColorClass = (color?: string) => {
  switch (color) {
    case "EMERALD":
      return "text-emerald-400 bg-emerald-400/10 from-emerald-500 to-emerald-300";
    case "BLUE":
      return "text-blue-400 bg-blue-400/10 from-blue-500 to-blue-300";
    case "CYAN":
      return "text-cyan-400 bg-cyan-400/10 from-cyan-500 to-cyan-300";
    case "PURPLE":
      return "text-purple-400 bg-purple-400/10 from-purple-500 to-purple-300";
    case "ROSE":
      return "text-rose-400 bg-rose-400/10 from-rose-500 to-rose-300";
    case "AMBER":
      return "text-amber-400 bg-amber-400/10 from-amber-500 to-amber-300";
    default:
      return "text-emerald-400 bg-emerald-400/10 from-emerald-500 to-emerald-300";
  }
};

export const formatarValorMeta = (
  valor: number,
  tipo: GoalType,
  unidade?: string,
) => {
  if (tipo === "MONETARY") {
    return formatCurrency(valor);
  }
  return `${valor} ${unidade || ""}`;
};

export const ProgressBar = ({
  atual,
  total,
  gradiente,
}: {
  atual: number;
  total: number;
  gradiente: string;
}) => {
  const percentual = total > 0 ? Math.min((atual / total) * 100, 100) : 0;
  const bgClasses = gradiente.includes("from-")
    ? gradiente
        .split(" ")
        .filter(
          (c) =>
            c.startsWith("from-") ||
            c.startsWith("to-") ||
            c.startsWith("bg-gradient"),
        )
        .join(" ")
    : "bg-emerald-500";

  return (
    <div className="h-3 w-full bg-bg-surface-hover rounded-full overflow-hidden">
      <div
        style={{ width: `${percentual}%` }}
        className={`h-full bg-linear-to-r ${bgClasses} shadow-[0_0_10px_rgba(0,0,0,0.3)]`}
      />
    </div>
  );
};

export const StatusBadge = ({ goal }: { goal: Goal }) => {
  const today = useBrowserToday();
  const { ratio: percent, known } = goalProgress(goal);
  if (!known) return null;
  const isComplete = percent >= 1;
  const isLate = today !== null && isCalendarDatePast(goal.deadline, today) && !isComplete;

  let style = {
    text: "No Foco",
    color: "text-emerald-500 bg-emerald-500/10 border-emerald-500/20",
  };

  if (isComplete)
    style = {
      text: "Concluído",
      color: "text-blue-500 bg-blue-500/10 border-blue-500/20",
    };
  else if (isLate)
    style = {
      text: "Atrasado",
      color: "text-rose-500 bg-rose-500/10 border-rose-500/20",
    };
  else if (percent < 0.2)
    style = {
      text: "Iniciando",
      color: "text-text-muted bg-zinc-500/10 border-zinc-500/20",
    };

  return (
    <span
      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${style.color}`}
    >
      {style.text}
    </span>
  );
};

// --- COMPONENTE PRINCIPAL ---

interface GoalItemProps {
  goal: Goal;
  onClick: (id: string) => void;
}

export function GoalItem({ goal, onClick }: GoalItemProps) {
  const { user } = useUser();
  const progress = goalProgress(goal);
  const percentual = progress.ratio * 100;
  const isConcluido = !user?.privacyMode && percentual >= 100;
  const colorClass = getGoalColorClass(goal.color);
  const [textColor, bgColor] = colorClass.split(" ");

  return (
    <div className="relative">
      <div
        onClick={() => !user?.privacyMode && onClick(goal.id)}
        role="button"
        tabIndex={user?.privacyMode ? -1 : 0}
        aria-disabled={user?.privacyMode || undefined}
        aria-label={`Ver detalhes da meta ${goal.title}`}
        onKeyDown={(event) => {
          if (!user?.privacyMode && event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            onClick(goal.id);
          }
        }}
        className={`
          bg-bg-surface border border-border-divider rounded-2xl p-5 
          group relative overflow-hidden h-full flex flex-col justify-between
          ${isConcluido ? 'border-emerald-500/30' : ''}
          ${user?.privacyMode ? 'cursor-default' : 'cursor-pointer hover:border-border-divider'}
        `}
      >
        <div className="flex justify-between items-start mb-4">
          <div className="flex min-w-0 gap-4">
            <div
              className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${textColor} ${bgColor}`}
            >
              {getGoalIcon(goal.icon)}
            </div>
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <h3
                className="font-bold text-lg text-text-main group-hover:text-emerald-400 transition-colors"
              >
                {goal.title}
              </h3>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                {!user?.privacyMode && <StatusBadge goal={goal} />}
                <span className="text-xs text-text-muted flex items-center gap-1">
                  <Calendar size={12} />{" "}
                  {formatCalendarDate(goal.deadline)}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div>
            <div className="flex justify-between items-end mb-2">
              <PrivacyBlur className={goal.useChecklist ? "text-sm font-bold text-text-main" : "text-2xl font-bold text-text-main"}>
                {progress.label ?? formatarValorMeta(goal.currentValue, goal.type, goal.unit)}
              </PrivacyBlur>
              <PrivacyBlur className="text-xs text-text-muted mb-1">
                {progress.known ? formatGoalPercent(percentual) : "—"}
              </PrivacyBlur>
            </div>
                  
            {goal.useChecklist && (
              <PrivacyBlur className="mb-2 text-xs text-text-muted">
                {reserveLabel(goal)}
              </PrivacyBlur>
            )}
            {progress.known && !user?.privacyMode && <ProgressBar
              atual={progress.current}
              total={progress.total}
              gradiente={colorClass}
            />}
        </div>
      </div>
    </div>
  );
}
