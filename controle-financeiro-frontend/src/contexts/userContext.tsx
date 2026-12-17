import { userService } from "@/services/userService";
import { Usuario } from "@/models/usuarioModel";
import { getUserFromToken } from "@/services/authService";
import { ApiError } from "@/services/api";
import { subscribeToSessionChange } from "@/actions/sessionBoundary";
import { useToast } from "./toastContext";
import {
  isAbortError,
  useRequestCoordinator,
} from "@/hooks/useRequestCoordinator";
import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";

type UserContextType = {
  user: Usuario | null;
  isLoading: boolean;
  refetchUser: () => Promise<void>;
  privacyPending: boolean;
  togglePrivacy: () => Promise<boolean>;
  clearUser: () => void;
};

const UserContext = createContext<UserContextType | undefined>(undefined);

export const UserProvider = ({ children }: { children: React.ReactNode }) => {
  const toast = useToast();
  const [user, setUser] = useState<Usuario | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const requests = useRequestCoordinator("authenticated-user");

  const [privacyPending, setPrivacyPending] = useState(false);
  const writingPrivacy = useRef(false);
  const privacyRevision = useRef(0);

  const togglePrivacy = useCallback(async () => {
    if (!user || writingPrivacy.current) return false;
    const request = requests.begin("privacy");
    const desired = !user.privacyMode;
    writingPrivacy.current = true;
    privacyRevision.current++;
    setPrivacyPending(true);
    const apply = (privacyMode: boolean) => setUser(current =>
      current?.id === user.id ? { ...current, privacyMode } : current);
    apply(desired);
    try {
      const { data } = await userService.updatePreferences({ privacyMode: desired });
      if (!request.isCurrent()) return false;
      if (data.id !== user.id || data.privacyMode !== desired) throw new Error("Preferência não confirmada");
      apply(desired);
      return true;
    } catch {
      if (request.isCurrent()) {
        // A failed request must never reveal amounts the user just hid.
        apply(true);
        toast.error("Valores ocultos nesta tela. Não foi possível salvar a preferência.");
      }
      return false;
    } finally {
      if (request.isCurrent()) {
        privacyRevision.current++;
        writingPrivacy.current = false;
        setPrivacyPending(false);
      }
      request.finish();
    }
  }, [requests, toast, user]);

  const refetchUser = useCallback(async () => {
    const request = requests.begin("current-user");
    const revision = privacyRevision.current;
    setIsLoading(true);

    try {
      const response = await getUserFromToken(request.signal);
      const userData = response?.data;

      if (!request.isCurrent()) return;

      const keepPrivacy = writingPrivacy.current || revision !== privacyRevision.current;
      setUser(previous => ({
        id: userData.id,
        nome: userData.nome,
        email: userData.email,
        privacyMode: keepPrivacy && previous && previous.id === userData.id ? previous.privacyMode : userData.privacyMode || false,
        darkMode: userData.darkMode ?? true,
        notifContas: userData.notifContas ?? true,
        notifSemanal: userData.notifSemanal ?? true,
        dashboardConfig: userData.dashboardConfig,
      }));

      if (userData.darkMode !== false) {
        document.documentElement.classList.add("dark");
        localStorage.setItem("theme-preference", "dark");
      } else {
        document.documentElement.classList.remove("dark");
        localStorage.setItem("theme-preference", "light");
      }
    } catch (error: unknown) {
      if (!request.isCurrent() || isAbortError(error)) return;

      if (error instanceof ApiError && error.status === 401) {
        // The HTTP client owns the single sessionExpired event.
        setUser(null);
      } else {
        toast.error(error instanceof Error ? error.message : "Não foi possível atualizar o perfil. Tente novamente.");
      }
    } finally {
      if (request.isCurrent()) setIsLoading(false);
      request.finish();
    }
  }, [requests, toast]);

  const clearUser = useCallback(() => {
    requests.invalidate();
    writingPrivacy.current = false;
    privacyRevision.current++;
    setPrivacyPending(false);
    setUser(null);
    setIsLoading(false);
  }, [requests]);

  useEffect(() => {
    refetchUser();
  }, [refetchUser]);

  useEffect(() => subscribeToSessionChange((change) => {
    clearUser();
    if (change === "login") void refetchUser();
  }), [clearUser, refetchUser]);

  useEffect(() => {
    window.addEventListener("sessionExpired", clearUser);
    return () => window.removeEventListener("sessionExpired", clearUser);
  }, [clearUser]);

  const contextValue = useMemo(
    () => ({
      user,
      isLoading,
      privacyPending,
      togglePrivacy,
      refetchUser,
      clearUser,
    }),
    [user, isLoading, refetchUser, clearUser, privacyPending, togglePrivacy],
  );

  return (
    <UserContext.Provider value={contextValue}>{children}</UserContext.Provider>
  );
};

export const useUserContext = (): UserContextType => {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error("useUser deve ser usado dentro de um UserProvider");
  }
  return context;
};
