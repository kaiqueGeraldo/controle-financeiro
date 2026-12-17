"use client";

import { monetaryAggregate } from "@/utils/monetaryAggregate";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  ReactNode,
  useRef,
  useMemo,
} from "react";
import { planningService } from "@/services/planningService";
import { useFinanceData } from "@/hooks/useFinanceData";
import { PlanItem, Category } from "@/types";
import { useUserContext } from "./userContext";
import { shiftMonth } from "@/utils/date";
import { onFinancialReconciliation } from "@/utils/financialReconciliation";
import {
  isAbortError,
  useRequestCoordinator,
} from "@/hooks/useRequestCoordinator";

interface PlanningContextType {
  items: PlanItem[];
  incomeForecast: number;
  categories: Category[];
  isLoading: boolean;
  error: Error | null;
  dateRef: Date;
  changeMonth: (direction: number) => void;
  refreshPlanning: (
    invalidateCache?: boolean,
    isBackground?: boolean,
  ) => Promise<void>;
  canGoBack: boolean;
  canGoForward: boolean;
}

const PlanningContext = createContext<PlanningContextType | undefined>(
  undefined,
);

export function PlanningProvider({ children, active = true, selectedMonth, onSelectMonth }: {
  active?: boolean;
  children: ReactNode;
  selectedMonth?: Date;
  onSelectMonth?: (date: Date) => void;
}) {
  const [localMonth, setLocalMonth] = useState(() => new Date());
  const dateRef = selectedMonth ?? localMonth;
  const [items, setItems] = useState<PlanItem[]>([]);
  const [incomeForecast, setIncomeForecast] = useState(0);
  const { categories: allCategories, error: categoryError, isLoading: loadingCategories, refresh: reloadCategories } = useFinanceData();
  const categories = useMemo(() => allCategories.filter(c => c.type === "EXPENSE" && !c.id.startsWith("temp-")), [allCategories]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const { user, isLoading: isLoadingUser } = useUserContext();
  const userId = user?.id;
  const requests = useRequestCoordinator(userId);

  // --- CACHE DE MEMÓRIA E CONTROLE DE DEBOUNCE ---
  const planCache = useRef<
    Record<string, { items: PlanItem[]; incomeForecast: number; expiresAt: number }>
  >({});
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const timerResolveRef = useRef<(() => void) | null>(null);

  const cancelScheduledFetch = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    timerResolveRef.current?.();
    timerResolveRef.current = null;
  }, []);

  const fetchData = useCallback(
    async (invalidateCache = false, isBackground = false, requireSuccess = false) => {
      if (isLoadingUser || !userId) {
        setIsLoading(false);
        return;
      }

      if (invalidateCache) {
        planCache.current = {};
      }

      const month = dateRef.getMonth() + 1;
      const year = dateRef.getFullYear();
      const cacheKey = `${userId}:${month}-${year}`;
      cancelScheduledFetch();
      requests.invalidate("planning");
      setError(null);

      if (
        !invalidateCache &&
        planCache.current[cacheKey] &&
        Date.now() < planCache.current[cacheKey].expiresAt
      ) {
        setItems(planCache.current[cacheKey].items);
        setIncomeForecast(planCache.current[cacheKey].incomeForecast);
        setIsLoading(false);
        return;
      }

      if (!isBackground) setIsLoading(true);

      cancelScheduledFetch();
      const request = requests.begin("planning");

      return new Promise<void>((resolve, reject) => {
        timerResolveRef.current = () => {
          if (requireSuccess) reject(new Error("Reconciliação do planejamento cancelada; atualize novamente."));
          else resolve();
        };
        timerRef.current = setTimeout(async () => {
          timerRef.current = null;
          timerResolveRef.current = null;

          try {
            const plansRes = await planningService.getByMonth(month, year, request.signal);

            if (!request.isCurrent()) {
              if (requireSuccess) reject(new Error("Leitura do planejamento substituída."));
              return;
            }

            const plan = plansRes?.data;
            if (!Array.isArray(plan?.items) || monetaryAggregate([plan.incomeForecast]) === null ||
              plan.items.some(item => monetaryAggregate([item?.amount]) === null)) {
              throw new Error("Planejamento incompleto. Atualize os dados.");
            }
            setItems(plan.items);
            setIncomeForecast(plan.incomeForecast);
            planCache.current[cacheKey] = {
              expiresAt: Date.now() + 60_000,
              items: plan.items,
              incomeForecast: plan.incomeForecast,
            };
          } catch (error: unknown) {
            if (request.isCurrent() && !isAbortError(error)) {
              setError(error instanceof Error ? error : new Error("Falha ao carregar planejamento."));
            }
            if (requireSuccess) reject(error);
            if (
              request.isCurrent() &&
              !isAbortError(error) &&
              !isHttpStatus(error, 403) &&
              !isHttpStatus(error, 401)
            ) {
              console.error("Erro ao buscar planejamento", error);
            }
          } finally {
            if (request.isCurrent()) setIsLoading(false);
            request.finish();
            resolve();
          }
        }, 350);
      });
    },
    [
      dateRef,
      userId,
      isLoadingUser,
      requests,
      cancelScheduledFetch,
    ],
  );

  useEffect(() => {
    setItems([]);
    setIncomeForecast(0);
    planCache.current = {};

    if (isLoadingUser) {
      setIsLoading(true);
    } else if (!userId) {
      setIsLoading(false);
    }
  }, [userId, isLoadingUser]);

  useEffect(() => {
    if (active) fetchData();
    return () => {
      cancelScheduledFetch();
      requests.invalidate("planning");
    };
  }, [active, fetchData, cancelScheduledFetch, requests]);

  useEffect(() => {
    if (!active) { planCache.current = {}; return; }
    const handleRefresh = () => {
      fetchData(true, true);
    };
    window.addEventListener("refreshPlanning", handleRefresh);
    return () => window.removeEventListener("refreshPlanning", handleRefresh);
  }, [active, fetchData]);

  useEffect(() => onFinancialReconciliation(() => fetchData(true, false, true)), [fetchData]);

  // --- LIMITES DE DATA ---
  const currentViewValue = dateRef.getFullYear() * 12 + dateRef.getMonth();
  const minLimitValue = 2025 * 12 + 0;
  const now = new Date();
  const maxLimitValue = (now.getFullYear() + 1) * 12 + 11;

  const canGoBack = currentViewValue > minLimitValue;
  const canGoForward = currentViewValue < maxLimitValue;

  const handleChangeMonth = useCallback(
    (direction: number) => {
      if (direction === -1 && !canGoBack) return;
      if (direction === 1 && !canGoForward) return;
      if (onSelectMonth) onSelectMonth(shiftMonth(dateRef, direction));
      else setLocalMonth(prev => shiftMonth(prev, direction));
    },
    [canGoBack, canGoForward, dateRef, onSelectMonth],
  );

  // A write may finish after navigation. Never issue a read for an obsolete month.
  const committedRead = useRef<typeof fetchData | null>(null);
  useLayoutEffect(() => {
    committedRead.current = active ? fetchData : null;
    return () => { committedRead.current = null; };
  }, [active, fetchData]);

  const handleRefreshPlanning = useCallback(
    async (invalidateCache = true, isBackground = true) => {
      if (categoryError) await reloadCategories();
      if (committedRead.current !== fetchData) {
        if (invalidateCache) planCache.current = {};
        return;
      }
      await fetchData(invalidateCache, isBackground);
    },
    [categoryError, reloadCategories, fetchData],
  );

  const contextValue = useMemo(
    () => ({
      items,
      incomeForecast,
      categories,
      isLoading: isLoading || !!loadingCategories,
      error: error ?? categoryError ?? null,
      dateRef,
      changeMonth: handleChangeMonth,
      refreshPlanning: handleRefreshPlanning,
      canGoBack,
      canGoForward,
    }),
    [
      items,
      incomeForecast,
      categories,
      isLoading,
      error,
      loadingCategories,
      categoryError,
      dateRef,
      handleChangeMonth,
      handleRefreshPlanning,
      canGoBack,
      canGoForward,
    ],
  );

  return (
    <PlanningContext.Provider value={contextValue}>
      {children}
    </PlanningContext.Provider>
  );
}

function isHttpStatus(error: unknown, status: number): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    error.status === status
  );
}

export function usePlanningContext() {
  const context = useContext(PlanningContext);
  if (!context)
    throw new Error(
      "usePlanningContext deve ser usado dentro de PlanningProvider",
    );
  return context;
}
