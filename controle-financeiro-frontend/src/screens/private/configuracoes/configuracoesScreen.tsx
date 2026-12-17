"use client";

import { ChangePasswordModal } from "@/components/forms/changePasswordModal";
import { ConfigDashboardModal } from "@/components/forms/configDashboardModal";
import { EditProfileModal } from "@/components/forms/editProfileModal";
import { FinanceProvider } from "@/contexts/financeContext";
import { ManageCategoriesModal } from "@/components/forms/manageCategoriesModal";
import { ConfirmationModal } from "@/components/modals/confirmModal";
import { ArchivedItems } from "@/components/screens/configuracoes/archivedItems";
import { ProfileSection } from "@/components/screens/configuracoes/profileSection";
import {
  NotificationsSection,
  PreferencesSection,
  SecuritySection,
} from "@/components/screens/configuracoes/settingsSections";
import { useAuthModals } from "@/contexts/modals/authModalContext";
import { useAuth } from "@/hooks/useAuth";
import { useSidebar } from "@/hooks/useSidebar";
import { useUser } from "@/hooks/useUser";
import { transactionService } from "@/services/transactionService";
import Link from "next/link";
import { userService } from "@/services/userService";
import { AlertCircle, ArrowLeft, CheckCircle2, ChevronRight, Info, ListChecks } from "lucide-react";
import { beginPageExit } from "@/utils/pageMotion";
import { useState } from "react";

export default function ConfiguracoesScreen() {
  const { user, refetchUser, togglePrivacy, privacyPending } = useUser();
  const { handleLogout } = useAuth();
  const { openLogout } = useAuthModals();
  const { scrolled } = useSidebar();

  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isChangePassOpen, setIsChangePassOpen] = useState(false);
  const [isDeleteAccOpen, setIsDeleteAccOpen] = useState(false);
  const [isManageCategoriesOpen, setIsManageCategoriesOpen] = useState(false);
  const [isConfigDashOpen, setIsConfigDashOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    message: string;
    type: "success" | "error" | "info";
  } | null>(null);
  const [pendingPreference, setPendingPreference] = useState<
    "privacyMode" | "darkMode" | "notifContas" | "notifSemanal" | null
  >(null);
  const [isExporting, setIsExporting] = useState(false);

  const showFeedback = (
    message: string,
    type: "success" | "error" | "info",
  ) => {
    setFeedback({ message, type });
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleTogglePreference = async (
    key: "privacyMode" | "darkMode" | "notifContas" | "notifSemanal",
  ) => {
    if (!user || pendingPreference || privacyPending) return;
    setPendingPreference(key);
    try {
      if (key === "privacyMode") {
        if (!await togglePrivacy()) return;
      } else {
        await userService.updatePreferences({ [key]: !user[key] });
        await refetchUser();
      }
      showFeedback("Preferência atualizada com sucesso!", "success");
    } catch {
      showFeedback("Erro ao alterar preferência", "error");
    } finally {
      setPendingPreference(null);
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await userService.deleteAccount();
      handleLogout(() => {});
    } catch {
      showFeedback(
        "Erro crítico ao excluir conta. Contate o suporte.",
        "error",
      );
    }
  };

  const handleExportData = async () => {
    if (isExporting) return;
    setIsExporting(true);
    showFeedback("Gerando planilha Excel, aguarde...", "info");
    try {
      const res = await transactionService.exportExcel();
      if (!(res?.data instanceof Blob) || res.data.size === 0) {
        throw new Error("A exportação não retornou um arquivo válido.");
      }

      const url = window.URL.createObjectURL(res.data);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `Extrato_KaiqueFinancas_${new Date().getTime()}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showFeedback("Planilha gerada com sucesso!", "success");
    } catch {
      showFeedback("Erro ao exportar a planilha. Tente novamente.", "error");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-base font-sans text-text-main pb-20">
      
      {/* HEADER PADRONIZADO COM BOTÃO VOLTAR */}
      <header
        className={`
          sticky top-0 z-30 transition-all duration-300 ease-in-out border-b border-border-divider
          ${scrolled ? "bg-bg-base/90 backdrop-blur-md py-3" : "bg-bg-base py-6"}
        `}
      >
        <div className="px-6 md:px-8 max-w-3xl mx-auto flex items-center gap-4">
          <button type="button"
            onClick={() => { beginPageExit(); window.history.back(); }}
            className="p-2 -ml-2 text-text-muted hover:text-text-main hover:bg-bg-surface-hover rounded-xl transition-colors cursor-pointer"
            aria-label="Voltar"
          >
             <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Ajustes</h1>
            <p className="text-text-muted text-sm hidden sm:block">Gerencie sua conta e preferências do app.</p>
          </div>
        </div>
      </header>

      <main className="settings-content px-6 md:px-8 max-w-3xl mx-auto mt-6 space-y-8">
        {/* COMPONENTE DE FEEDBACK INLINE */}
        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            aria-live={feedback.type === "error" ? "assertive" : "polite"}
            className={`p-4 rounded-xl border flex items-start gap-3 transition-all animate-in fade-in slide-in-from-top-4 
            ${feedback.type === "success" ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" : ""}
            ${feedback.type === "error" ? "bg-rose-500/10 border-rose-500/20 text-rose-400" : ""}
            ${feedback.type === "info" ? "bg-blue-500/10 border-blue-500/20 text-blue-400" : ""}
          `}
          >
            {feedback.type === "success" && (
              <CheckCircle2 className="shrink-0 mt-0.5" size={18} />
            )}
            {feedback.type === "error" && (
              <AlertCircle className="shrink-0 mt-0.5" size={18} />
            )}
            {feedback.type === "info" && (
              <Info className="shrink-0 mt-0.5" size={18} />
            )}
            <p className="text-sm font-medium">{feedback.message}</p>
          </div>
        )}

        <ProfileSection
          user={user}
          onEditClick={() => setIsEditProfileOpen(true)}
        />

        <Link href="/onboarding" onNavigate={beginPageExit}
          className="flex items-center gap-4 rounded-2xl border border-border-divider bg-bg-surface p-4 hover:bg-bg-surface-hover/50 motion-safe:transition-colors">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-bg-surface-hover text-text-muted">
            <ListChecks size={20} aria-hidden />
          </span>
          <span><strong className="block">Configuração inicial</strong>
            <span className="text-sm text-text-muted">Organize suas contas ou retome de onde parou.</span>
          </span>
          <ChevronRight aria-hidden size={18} className="ml-auto shrink-0 text-text-muted" />
        </Link>

        {user && <ArchivedItems key={user.id} />}

        {user ? (
          <>
            <PreferencesSection
              privacyMode={user.privacyMode ?? true}
              darkMode={user.darkMode || false}
              onTogglePrivacy={() => handleTogglePreference("privacyMode")}
              onToggleDark={() => handleTogglePreference("darkMode")}
              onManageCategories={() => setIsManageCategoriesOpen(true)}
              onConfigDashboard={() => setIsConfigDashOpen(true)}
              pendingPreference={privacyPending ? "privacyMode" : pendingPreference}
            />

            <NotificationsSection
              notifContas={user.notifContas ?? true}
              notifSemanal={user.notifSemanal ?? true}
              onToggleContas={() => handleTogglePreference("notifContas")}
              onToggleSemanal={() => handleTogglePreference("notifSemanal")}
              pendingPreference={privacyPending ? "privacyMode" : pendingPreference}
            />
          </>
        ) : (
          <p role="status" className="text-sm text-text-muted">Carregando preferências…</p>
        )}

        <SecuritySection
          onChangePassword={() => setIsChangePassOpen(true)}
          onExportData={handleExportData}
          onLogout={openLogout}
          onDeleteAccount={() => setIsDeleteAccOpen(true)}
          isExporting={isExporting}
        />

        <div className="text-center pt-8 pb-4">
          <p className="text-text-muted text-xs">Kaique Finanças v1.0.0</p>
          <p className="text-zinc-700 text-[10px] mt-1">
            Feito com 💚 e Next.js
          </p>
        </div>
      </main>

      {/* MODAIS LOCAIS */}
      <EditProfileModal
        isOpen={isEditProfileOpen}
        onClose={() => setIsEditProfileOpen(false)}
      />
      <ChangePasswordModal
        isOpen={isChangePassOpen}
        onClose={() => setIsChangePassOpen(false)}
      />
      {isManageCategoriesOpen && user && (
        <FinanceProvider key={user.id} categoriesOnly>
          <ManageCategoriesModal isOpen onClose={() => setIsManageCategoriesOpen(false)} />
        </FinanceProvider>
      )}
      <ConfigDashboardModal
        isOpen={isConfigDashOpen}
        onClose={() => setIsConfigDashOpen(false)}
      />
      <ConfirmationModal
        isOpen={isDeleteAccOpen}
        onClose={() => setIsDeleteAccOpen(false)}
        onConfirm={handleDeleteAccount}
        title="Excluir Conta"
        message="ATENÇÃO: Todos os seus dados, cartões, extratos e metas serão apagados permanentemente. Esta ação não tem volta."
        confirmText="Excluir Conta"
        confirmColor="bg-rose-600 hover:bg-rose-700 text-text-main"
      />
    </div>
  );
}
