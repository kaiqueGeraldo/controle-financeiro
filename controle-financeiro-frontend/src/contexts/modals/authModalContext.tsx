"use client";

import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";

interface AuthModalContextType {
  isLogoutOpen: boolean;
  isSessionExpired: boolean;
  openLogout: () => void;
  closeLogout: () => void;
  closeSessionExpired: () => void;
}

type AuthModalContextActions = Pick<AuthModalContextType, Extract<keyof AuthModalContextType, `open${string}` | `close${string}`>>;
const Actions = createContext<AuthModalContextActions | undefined>(undefined);
const AuthModalContext = createContext<AuthModalContextType | undefined>(undefined);

export function AuthModalProvider({ children }: { children: ReactNode }) {
  const [isLogoutOpen, setIsLogoutOpen] = useState(false);
  const [isSessionExpired, setIsSessionExpired] = useState(false);

  useEffect(() => {
    const handleSessionExpired = () => setIsSessionExpired(true);
    window.addEventListener("sessionExpired", handleSessionExpired);
    return () => window.removeEventListener("sessionExpired", handleSessionExpired);
  }, []);

  const actions = useMemo(() => ({
    openLogout: () => setIsLogoutOpen(true),
    closeLogout: () => setIsLogoutOpen(false),
    closeSessionExpired: () => setIsSessionExpired(false),
  }), []);

  const value = useMemo(() => ({
    ...actions,
    isLogoutOpen,
    isSessionExpired,
  }), [actions, isLogoutOpen, isSessionExpired]);

  return (
    <Actions.Provider value={actions}>
      <AuthModalContext.Provider value={value}>{children}</AuthModalContext.Provider>
    </Actions.Provider>
  );
}

export const useAuthModals = () => {
  const actions = useContext(Actions);
  if (!actions) throw new Error("useAuthModals deve ser usado dentro do AuthModalProvider");
  return actions;
};

export const useAuthModalState = () => {
  const context = useContext(AuthModalContext);
  if (!context) throw new Error("useAuthModalState deve ser usado dentro do AuthModalProvider");
  return context;
};