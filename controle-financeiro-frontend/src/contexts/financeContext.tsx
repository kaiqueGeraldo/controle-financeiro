import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  ReactNode,
  useMemo,
  useRef,
} from "react";
import { accountService } from "@/services/accountService";
import { categoryService } from "@/services/categoryService";
import { Account, AccountPosition, Category, CreateCategoryDTO } from "@/types";
import { useUser } from "@/hooks/useUser";
import { useOptimisticMutation } from "@/hooks/useOptimisticMutation";
import {
  isAbortError,
  useRequestCoordinator,
} from "@/hooks/useRequestCoordinator";

interface FinanceContextType {
  accounts: Account[];
  categories: Category[];
  saldoTotal: number|null;
  accountPosition:AccountPosition|null;
  isLoading: boolean;
  error: Error | null;
  refreshReferences: () => Promise<void>;
  refresh: (requireSuccess?: boolean) => Promise<void>;
  createCategory: (data: CreateCategoryDTO) => Promise<void>;
  updateCategory: (
    id: string,
    data: Partial<CreateCategoryDTO>,
  ) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
}

const FinanceContext = createContext<FinanceContextType | undefined>(undefined);
const onboardingCompletedEvent = "onboardingCompleted";
type OnboardingCompletion = { owner: string; operationId: string };

export function notifyOnboardingCompleted(owner: string, operationId: string) {
  window.dispatchEvent(new CustomEvent<OnboardingCompletion>(onboardingCompletedEvent, {
    detail: { owner, operationId },
  }));
}

export function FinanceProvider({ children, active = true, categoriesOnly = false }: { children: ReactNode; active?: boolean; categoriesOnly?: boolean }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountPosition,setAccountPosition]=useState<AccountPosition|null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const { user, isLoading: isLoadingUser } = useUser();
  const userId = active ? user?.id : undefined;
  const requests = useRequestCoordinator(userId);

  // Per-provider memory only. Balance and position are always read together.
  const categoryExpiry = useRef(0);
  const readRevision = useRef(0);
  const fetchData = useCallback(
    async (requireSuccess = false) => {
      if (isLoadingUser || !userId) {
        setIsLoading(false);
        if (requireSuccess) throw new Error("Sessão indisponível para reconciliar contas.");
        return;
      }

      readRevision.current++;
      const request = requests.begin("finance-data");
      setIsLoading(true);
      setError(null);
      try {
        const [accountsResult, categoriesResult, positionResult] = await Promise.all([
          categoriesOnly ? null : accountService.getAll(request.signal),
          requireSuccess || Date.now() >= categoryExpiry.current
            ? categoryService.getAll(undefined, request.signal)
            : null,
          categoriesOnly ? null : accountService.getPosition(request.signal),
        ]);

        if (!request.isCurrent()) {
          if (requireSuccess) throw new Error("Leitura de contas substituída; atualize novamente.");
          return;
        }
        if (accountsResult) setAccounts(accountsResult.data ?? []);
        if (positionResult) setAccountPosition(positionResult.data);
        if (categoriesResult) {
          setCategories(categoriesResult.data ?? []);
          categoryExpiry.current = Date.now() + 5 * 60_000;
        }
      } catch (error: unknown) {
        if (request.isCurrent() && !isAbortError(error)) {
          setError(
            error instanceof Error
              ? error
              : new Error("Falha ao carregar dados financeiros."),
          );
        }
        if (
          request.isCurrent() &&
          !isAbortError(error) &&
          (!isHttpStatus(error, 403) && !isHttpStatus(error, 401))
        ) {
          console.error("Erro ao carregar dados financeiros", error);
        }
        if (requireSuccess) throw error;
      } finally {
        if (request.isCurrent()) setIsLoading(false);
        request.finish();
      }
    },
    [userId, isLoadingUser, requests, categoriesOnly],
  );

  useEffect(() => {
    setAccounts([]);
    setAccountPosition(null);
    categoryExpiry.current = 0;
    setCategories([]);
    setError(null);

    if (isLoadingUser) {
      setIsLoading(true);
      return;
    }

    fetchData();
  }, [userId, isLoadingUser, fetchData]);

  useEffect(() => {
    const refreshedReceipts = new Set<string>();
    // Batch only synchronous invalidations. A later write needs a fresh read,
    // even if the previous request is still running.
    let queued = false;
    let disposed = false;
    const handleRefresh = () => {
      if (queued) return;
      queued = true;
      const revision = readRevision.current;
      void Promise.resolve().then(() => {
        queued = false;
        if (!disposed && revision === readRevision.current) void fetchData();
      });
    };
    const handleOnboardingCompleted = (event: Event) => {
      const receipt = (event as CustomEvent<OnboardingCompletion>).detail;
      if (!receipt || receipt.owner !== userId || refreshedReceipts.has(receipt.operationId)) return;

      refreshedReceipts.add(receipt.operationId);
      categoryExpiry.current = 0;
      handleRefresh();
    };
    window.addEventListener("refreshFinance", handleRefresh);
    window.addEventListener(onboardingCompletedEvent, handleOnboardingCompleted);
    return () => {
      disposed = true;
      window.removeEventListener("refreshFinance", handleRefresh);
      window.removeEventListener(onboardingCompletedEvent, handleOnboardingCompleted);
    };
  }, [fetchData, userId]);

  const saldoTotal = useMemo(() => {
    return !accountPosition || accountPosition.outsideSupportedRange ? null : Number(accountPosition.totalBalance);
  }, [accountPosition]);

  const reloadCategories = useCallback(async () => {
    categoryExpiry.current = 0;
    await fetchData();
  }, [fetchData]);

  const { mutate: createCategory } = useOptimisticMutation({
    mutationFn: (data: CreateCategoryDTO) => categoryService.create(data),
    onMutate: (data) => {
      const fakeCategory = { ...data, id: `temp-${Date.now()}` } as Category;
      setCategories((previous) => [...previous, fakeCategory]);
      return { temporaryId: fakeCategory.id };
    },
    onError: async (_error, _variables, context) => {
      setCategories((current) =>
        current.filter((category) => category.id !== context.temporaryId),
      );
      await reloadCategories();
    },
    onSuccess: reloadCategories,
    getMutationKey: () => "create-category",
    scopeKey: userId,
  });

  const { mutate: updateCategory } = useOptimisticMutation({
    mutationFn: (data: { id: string; payload: Partial<CreateCategoryDTO> }) =>
      categoryService.update(data.id, data.payload),
    onMutate: ({ id, payload }) => {
      const previousCategory = categories.find((category) => category.id === id);
      setCategories((current) =>
        current.map((category) =>
          category.id === id ? { ...category, ...payload } : category,
        ),
      );
      return { previousCategory };
    },
    onError: async (_error, variables, context) => {
      if (context.previousCategory) {
        setCategories((current) =>
          current.map((category) =>
            category.id === variables.id ? context.previousCategory! : category,
          ),
        );
      }
      await reloadCategories();
    },
    onSuccess: async () => {
      await reloadCategories();
      window.dispatchEvent(new Event("refreshExtract"));
    },
    getMutationKey: ({ id }) => id,
    scopeKey: userId,
  });

  const { mutate: deleteCategory } = useOptimisticMutation({
    mutationFn: (id: string) => categoryService.delete(id),
    onMutate: (id) => {
      const index = categories.findIndex((category) => category.id === id);
      const deletedCategory = index >= 0 ? categories[index] : undefined;
      setCategories((current) =>
        current.filter((category) => category.id !== id),
      );
      return { deletedCategory, index };
    },
    onError: async (_error, _id, context) => {
      const deletedCategory = context.deletedCategory;
      if (deletedCategory) {
        setCategories((current) => {
          if (current.some((category) => category.id === deletedCategory.id)) {
            return current;
          }
          const restored = [...current];
          restored.splice(Math.max(0, context.index), 0, deletedCategory);
          return restored;
        });
      }
      await reloadCategories();
    },
    onSuccess: async () => {
      await reloadCategories();
      window.dispatchEvent(new Event("refreshExtract"));
    },
    getMutationKey: (id) => id,
    scopeKey: userId,
  });

  const contextValue = useMemo(
    () => ({
      accounts,
      categories,
      saldoTotal,
      accountPosition,
      isLoading,
      error,
      refresh: fetchData,
      refreshReferences: reloadCategories,
      createCategory: async (data: CreateCategoryDTO) => {
        await createCategory(data);
      },
      updateCategory: async (id: string, data: Partial<CreateCategoryDTO>) => {
        await updateCategory({ id, payload: data });
      },
      deleteCategory: async (id: string) => {
        await deleteCategory(id);
      },
    }),
    [
      accounts,
      categories,
      saldoTotal,
      accountPosition,
      isLoading,
      error,
      fetchData,
      reloadCategories,
      createCategory,
      updateCategory,
      deleteCategory,
    ],
  );

  return (
    <FinanceContext.Provider value={contextValue}>
      {children}
    </FinanceContext.Provider>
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

export function useFinanceContext() {
  const context = useContext(FinanceContext);
  if (!context)
    throw new Error("useFinanceContext must be used within FinanceProvider");
  return context;
}
