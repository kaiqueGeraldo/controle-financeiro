import { onFinancialReconciliation } from "@/utils/financialReconciliation";
import { compareOperationTime } from "@/services/temporal";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useFinanceData } from "./useFinanceData";
import { transactionService } from "@/services/transactionService";
import { Transaction, CreateTransactionDTO } from "@/types";
import { useOptimisticMutation } from "./useOptimisticMutation";
import { shiftMonth } from "@/utils/date";
import { useUser } from "./useUser";
import {
  isAbortError,
  useRequestCoordinator,
} from "./useRequestCoordinator";

const CACHE_TTL_MS = 30_000;
const MAX_FILTERS = 8;

interface ExtractCacheData {
  transactions: Transaction[];
  summary: import("@/types").CashSummaryResponse | null;
  fetchedAt: number;
  hasMore: boolean;
}

export function useExtract() {
  const {
    accounts,
    categories,
    refresh: refreshGlobal,
    isLoading: isLoadingGlobal,
    error: financeError,
  } = useFinanceData();
  const { user, isLoading: isUserLoading } = useUser();
  const userId = user?.id;
  const requests = useRequestCoordinator(userId);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<ExtractCacheData["summary"] | null>(null);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [loaded, setLoaded] = useState<{ owner: string; key: string } | null>(null);
  const [error, setError] = useState<Error | null>(null);

  const [page, setPage] = useState(0);
  const [requestedPage, setRequestedPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  const [selectedTransactionId, setSelectedTransactionId] = useState<
    string | null
  >(null);
  const [dateRef, setDateRef] = useState(new Date());
  const [filterType, setFilterType] = useState<"todos" | "INCOME" | "EXPENSE" | "TRANSFER" | "RECEIVABLE">(
    "todos",
  );
  const [accountFilter, setAccountFilter] = useState<{ owner: string; accountId: string } | null>(null);
  const requestedAccount = accountFilter && accountFilter.owner === userId ? accountFilter.accountId : "todas";
  const removedAccount = requestedAccount !== "todas" && !isLoadingGlobal && !financeError &&
    !accounts.some(account => account.id === requestedAccount);
  const filterAccountId = removedAccount ? "todas" : requestedAccount;
  const cacheKey = `${userId}:${dateRef.getFullYear()}-${dateRef.getMonth() + 1}-${filterType}-${filterAccountId}`;
  const sameOwner = !!userId && loaded?.owner === userId;
  const isFiltering = sameOwner && (loaded.key !== cacheKey || (isLoadingList && requestedPage === 0));

  useEffect(() => {
    if (removedAccount || (accountFilter && accountFilter.owner !== userId)) {
      setAccountFilter(previous => previous === accountFilter ? null : previous);
    }
  }, [accountFilter, removedAccount, userId]);

  // Keep only complete first pages. Additional pages belong to the current view.
  const extractCache = useRef(new Map<string, ExtractCacheData>());
  const accountIds = useMemo(() => JSON.stringify(accounts.map(account => account.id).sort()), [accounts]);
  const knownAccounts = useRef<string | null>(null);
  const fetchExtract = useCallback(
    async function readPage(currentPage: number, previousRows?: Transaction[], invalidateCache = false, requireSuccess = false): Promise<void> {
      const append = previousRows !== undefined;
      if (isUserLoading || !userId) {
        setIsLoadingList(false);
        return;
      }

      requests.invalidate("extract");
      setIsLoadingList(true);
      setError(null);
      setRequestedPage(currentPage);
      if (!append) setSummary(null);

      const month = dateRef.getMonth() + 1;
      const year = dateRef.getFullYear();

      const cache = extractCache.current;
      if (invalidateCache) cache.clear();
      const cached = !append && currentPage === 0 ? cache.get(cacheKey) : undefined;
      if (cached) {
        cache.delete(cacheKey);
        const age = Date.now() - cached.fetchedAt;
        if (age >= 0 && age < CACHE_TTL_MS) {
          cache.set(cacheKey, cached);
          setTransactions(cached.transactions);
          setSummary(cached.summary);
          setPage(0);
          setHasMore(cached.hasMore);
          setIsLoadingList(false);
          setLoaded({ owner: userId, key: cacheKey });
          return;
        }
      }

      const request = requests.begin("extract");

      try {
        const listRequest = transactionService.getAll({
          page: currentPage,
          size: 30,
          month,
          year,
          type: filterType === "todos" ? undefined : filterType === "RECEIVABLE" ? "INCOME" : filterType,
          ...(filterType === "RECEIVABLE" && { receivable: true }),
          accountId: filterAccountId === "todas" ? undefined : filterAccountId,
          signal: request.signal,
        });
        const summaryRequest = append || filterType === "RECEIVABLE" ? null : transactionService.getSummary({
          month, year,
          type: filterType,
          accountId: filterAccountId,
          signal: request.signal,
        });
        const [res, summaryRes] = await Promise.all([listRequest, summaryRequest]);

        if (!request.isCurrent()) {
          if(requireSuccess)throw new Error("A consulta foi substituída. Atualize os dados novamente.");
          return;
        }

        if (!res?.data) throw new Error("Lista do extrato indisponível.");
        const newData = res.data;
        const more = newData.page.number < newData.page.totalPages - 1;
        if (previousRows) {
          // Offset pagination can shift after an external insert. Discard the
          // inconsistent snapshot and refresh page zero and its summary once.
          const ids = new Set(previousRows.map(row => row.id));
          if (newData.content.some(row => ids.has(row.id))) {
            return readPage(0, undefined, true);
          }
          setTransactions(current => [...current, ...newData.content]);
        } else {
          if (filterType !== "RECEIVABLE" && !summaryRes?.data) throw new Error("Resumo global do extrato indisponível.");
          if (cache.size >= MAX_FILTERS) {
            const oldest = cache.keys().next();
            if (!oldest.done) cache.delete(oldest.value);
          }
          cache.set(cacheKey, {
            transactions: newData.content,
            summary: summaryRes?.data ?? null,
            fetchedAt: Date.now(),
            hasMore: more,
          });
          setTransactions(newData.content);
          setSummary(summaryRes?.data ?? null);
          setLoaded({ owner: userId, key: cacheKey });
        }
        setHasMore(more);
        setPage(currentPage);
      } catch (error: unknown) {
        if (request.isCurrent() && !isAbortError(error)) {
          setError(
            error instanceof Error
              ? error
              : new Error("Falha ao carregar o extrato."),
          );
          console.error("Erro ao buscar extrato paginado", error);
        }
        if(requireSuccess)throw error;
      } finally {
        if (request.isCurrent()) {
          setIsLoadingList(false);
        }
        request.finish();
      }
    },
    [
      cacheKey,
      dateRef,
      filterType,
      filterAccountId,
      isUserLoading,
      userId,
      requests,
    ],
  );

  const lastQuery = useRef<typeof fetchExtract | null>(null);
  // Only session changes discard the mounted rows before replacement data arrives.
  useEffect(() => {
    requests.invalidate("extract");
    extractCache.current.clear();
    knownAccounts.current = null;
    lastQuery.current = null;
    setLoaded(null);
    setTransactions([]);
  }, [userId, isUserLoading, requests]);

  useEffect(() => {
    const validAccounts = !isLoadingGlobal && !financeError;
    const changed = validAccounts && knownAccounts.current !== null && knownAccounts.current !== accountIds;
    if (validAccounts) knownAccounts.current = accountIds;
    // A change to a different account invalidates the other tabs, but the
    // selected account still has the same query and ownership.
    if (changed) extractCache.current.clear();
    if (lastQuery.current === fetchExtract && (!changed || filterAccountId !== "todas")) return;
    lastQuery.current = fetchExtract;
    setSummary(null);
    setPage(0);
    setHasMore(false);
    setSelectedTransactionId(null);
    void fetchExtract(0);
  }, [accountIds, fetchExtract, filterAccountId, isLoadingGlobal, financeError]);

  // Listener de Mutações Globais (Nova Transação vinda do Modal Superior)
  useEffect(() => {
    const handleRefresh = () => {
      setPage(0);
      void fetchExtract(0, undefined, true);
    };
    window.addEventListener("refreshExtract", handleRefresh);
    const unsubscribe = onFinancialReconciliation(() => fetchExtract(0, undefined, true, true));
    return () => {
      window.removeEventListener("refreshExtract", handleRefresh);
      unsubscribe();
    };
  }, [fetchExtract]);

  const loadMore = () => {
    if (hasMore && !isLoadingList && !isFiltering) {
      const nextPage = page + 1;
      fetchExtract(nextPage, transactions);
    }
  };

  const groupedTransactions = useMemo(() => {
    const groups: { [key: string]: Transaction[] } = {};
    transactions.forEach((t) => {
      const day = filterType === "RECEIVABLE" ? t.dueDate ?? t.date : t.date;
      if (!groups[day]) groups[day] = [];
      groups[day].push(t);
    });

    return Object.keys(groups)
      .sort((a, b) => filterType === "RECEIVABLE" ? a.localeCompare(b) : b.localeCompare(a))
      .map((date) => ({
        date,
        items: groups[date].sort(
          (a, b) =>
            compareOperationTime(a, b),
        ),
      }));
  }, [transactions, filterType]);

  const currentViewValue = dateRef.getFullYear() * 12 + dateRef.getMonth();
  const minLimitValue = 2025 * 12 + 0;
  const maxLimitValue =
    new Date().getFullYear() * 12 + new Date().getMonth() + 1;

  const changeMonth = (direction: number) => {
    setDateRef((previous) => shiftMonth(previous, direction));
  };

  const { mutate: deleteTransactionOptimistic } = useOptimisticMutation({
    mutationFn: (id: string) => transactionService.delete(id),
    onMutate: (id) => {
      extractCache.current.clear();
      const index = transactions.findIndex((transaction) => transaction.id === id);
      const deletedTransaction =
        index >= 0 ? transactions[index] : undefined;

      setTransactions((prev) => prev.filter((t) => t.id !== id));
      setSelectedTransactionId(null);

      return { deletedTransaction, index };
    },
    onError: async (_error, _id, context) => {
      const deletedTransaction = context.deletedTransaction;
      if (deletedTransaction) {
        setTransactions((current) => {
          if (
            current.some(
              (transaction) => transaction.id === deletedTransaction.id,
            )
          ) {
            return current;
          }
          const restored = [...current];
          restored.splice(
            Math.max(0, context.index),
            0,
            deletedTransaction,
          );
          return restored;
        });
      }
      await fetchExtract(0, undefined, true);
    },
    onSuccess: () => {
      refreshGlobal();
      window.dispatchEvent(new Event("refreshExtract"));
    },
    getMutationKey: (id) => id,
    scopeKey: userId,
  });

  const { mutate: updateTransactionOptimistic } = useOptimisticMutation({
    mutationFn: (data: {
      id: string;
      payload: Partial<CreateTransactionDTO>;
    }) => transactionService.update(data.id, data.payload),

    onMutate: ({ id, payload }) => {
      extractCache.current.clear();
      const previousTransaction = transactions.find(
        (transaction) => transaction.id === id,
      );

      setTransactions((prev) =>
        prev.map((t) => {
          if (t.id === id) {
            const catName = payload.categoryId
              ? categories.find((c) => c.id === payload.categoryId)?.name
              : t.categoryName;
            return {
              ...t,
              ...payload,
              categoryName: catName || t.categoryName,
            } as Transaction;
          }
          return t;
        }),
      );

      return { previousTransaction };
    },
    onError: async (_error, variables, context) => {
      if (context.previousTransaction) {
        setTransactions((current) =>
          current.map((transaction) =>
            transaction.id === variables.id
              ? context.previousTransaction!
              : transaction,
          ),
        );
      }
      await fetchExtract(0, undefined, true);
    },
    onSuccess: () => {
      refreshGlobal();
      window.dispatchEvent(new Event("refreshExtract"));
    },
    getMutationKey: ({ id }) => id,
    scopeKey: userId,
  });

  return {
    groupedTransactions: sameOwner ? groupedTransactions : [],
    summary: sameOwner && !isFiltering ? summary : null,
    accounts,
    categories,
    isInitialLoading: isLoadingGlobal || isUserLoading || (!!userId && !sameOwner && !error),
    isFiltering,
    isLoadingMore: isLoadingList && requestedPage > 0,
    error: financeError ?? error,
    retry: () => financeError ? refreshGlobal() : fetchExtract(0, undefined, true),
    reconcile: () => fetchExtract(0, undefined, true, true),
    hasMore,
    loadMore,
    filters: {
      date: dateRef,
      formattedDate: dateRef.toLocaleDateString("pt-BR", {
        month: "long",
        year: "numeric",
      }),
      type: filterType,
      accountId: filterAccountId,
    },
    setFilterType,
    setFilterAccountId: (accountId: string) => setAccountFilter(
      userId && accountId !== "todas" ? { owner: userId, accountId } : null,
    ),
    changeMonth,
    selectedTransactionId,
    setSelectedTransactionId,
    selectedTransaction: sameOwner && !isFiltering ? transactions.find(
      (t) => t.id === selectedTransactionId,
    ) : undefined,
    deleteTransaction: async (id: string) => {
      await deleteTransactionOptimistic(id);
    },
    updateTransaction: async (
      id: string,
      data: Partial<CreateTransactionDTO>,
    ) => {
      await updateTransactionOptimistic({ id, payload: data });
    },
    canGoBack: currentViewValue > minLimitValue,
    canGoForward: currentViewValue < maxLimitValue,
  };
}
