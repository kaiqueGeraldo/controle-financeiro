"use client";

import { usePathname } from "next/navigation";
import { ReactNode, useState } from "react";
import { BrowserTodayProvider } from "@/contexts/browserTodayContext";
import { ToastProvider } from "@/contexts/toastContext";
import { UserProvider, useUserContext } from "@/contexts/userContext";
import { SidebarProvider } from "@/contexts/sidebarContext";
import { FinanceProvider } from "@/contexts/financeContext";
import { GoalsProvider } from "@/contexts/goalsContext";
import { PlanningProvider } from "@/contexts/planningContext";
import { InvestmentsProvider } from "@/contexts/investmentsContext";
import { HabitsProvider } from "@/contexts/habitsContext";
import { DashboardProvider } from "@/contexts/dashboardContext";
import { AuthModalProvider } from "@/contexts/modals/authModalContext";
import { TransactionModalProvider } from "@/contexts/modals/transactionModalContext";
import { AccountModalProvider } from "@/contexts/modals/accountModalContext";
import { CardModalProvider } from "@/contexts/modals/cardModalContext";
import { PlanningModalProvider } from "@/contexts/modals/planningModalContext";
import { GoalModalProvider } from "@/contexts/modals/goalModalContext";
import { InvestmentModalProvider } from "@/contexts/modals/investmentModalContext";
import { HabitModalProvider } from "@/contexts/modals/habitModalContext";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <BrowserTodayProvider>
      <ToastProvider>
        <UserProvider>
          <AuthModalProvider>
            <RouteProviders>{children}</RouteProviders>
          </AuthModalProvider>
        </UserProvider>
      </ToastProvider>
    </BrowserTodayProvider>
  );
}


// Preserve the selected month across settings without keeping financial data mounted.
function RouteProviders({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user } = useUserContext();
  const [period, setPeriod] = useState<{ owner: string; date: Date } | null>(null);
  if (pathname === "/configuracoes" || pathname === "/auth") return <SidebarProvider>{children}</SidebarProvider>;
  // Keep modal and reconciliation contexts mounted, but only load their route's data.
  const home = pathname === "/";
  const goals = pathname === "/metas";
  const habits = pathname === "/habitos";
  const investments = pathname === "/investimentos";
  const planning = pathname === "/planejamento";
  const accounts = pathname === "/contas";
  const finance = home || goals || investments || accounts || planning ||
    pathname === "/extrato" || pathname === "/cartoes";

  return (
    <TransactionModalProvider>
      <AccountModalProvider>
        <CardModalProvider>
          <PlanningModalProvider>
            <GoalModalProvider>
              <InvestmentModalProvider>
                <HabitModalProvider>
                  <FinanceProvider active={finance} categoriesOnly={planning}>
                    <DashboardProvider active={home}>
                      <GoalsProvider active={home || goals || habits || investments}>
                        <PlanningProvider
                          active={planning}
                          selectedMonth={user && period?.owner === user.id ? period.date : undefined}
                          onSelectMonth={date => { if (user) setPeriod({ owner: user.id, date }); }}
                        >
                          <InvestmentsProvider active={home || goals || investments || accounts}>
                            <HabitsProvider active={habits || goals}>
                              <SidebarProvider>{children}</SidebarProvider>
                            </HabitsProvider>
                          </InvestmentsProvider>
                        </PlanningProvider>
                      </GoalsProvider>
                    </DashboardProvider>
                  </FinanceProvider>
                </HabitModalProvider>
              </InvestmentModalProvider>
            </GoalModalProvider>
          </PlanningModalProvider>
        </CardModalProvider>
      </AccountModalProvider>
    </TransactionModalProvider>
  );
}
