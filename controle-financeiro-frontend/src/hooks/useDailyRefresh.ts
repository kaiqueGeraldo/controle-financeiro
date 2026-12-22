import { useEffect, useEffectEvent } from "react";
import { delayUntilNextProductDay, productDateString } from "@/utils/date";

// The two daily jobs start at 00:05 Brasília. Refresh once after the usual
// processing window. This is cache invalidation, not proof of job completion.
const OFFSET = 6 * 60_000;

export function useDailyRefresh(owner: string | undefined, refresh: () => void) {
  const onRefresh = useEffectEvent(refresh);
  useEffect(() => {
    if (!owner) return;
    const shiftedNow = () => new Date(Date.now() - OFFSET);
    let lastDay = productDateString(shiftedNow());
    let timer: number;
    const check = () => {
      window.clearTimeout(timer);
      const now = shiftedNow();
      const day = productDateString(now);
      timer = window.setTimeout(check, delayUntilNextProductDay(now));
      if (day === lastDay || document.visibilityState === "hidden") return;
      lastDay = day;
      onRefresh();
    };
    check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [owner]);
}
