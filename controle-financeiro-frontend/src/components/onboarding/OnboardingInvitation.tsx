"use client";
import { useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, ArrowRight } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { useUser } from "@/hooks/useUser";
import { dismissOnboardingInvite, getOnboardingInvite, subscribeOnboardingInvite } from "@/services/onboarding/invitation";
const serverSnapshot = () => null;

export function OnboardingInvitation() {
  const { user } = useUser();
  const router = useRouter();
  const owner = useSyncExternalStore(subscribeOnboardingInvite, getOnboardingInvite, serverSnapshot);
  return <Modal isOpen={!!user && owner === user.email} onClose={dismissOnboardingInvite} title="Vamos organizar seu ponto de partida?">
    <div className="space-y-5 text-text-main">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-500"><Sparkles aria-hidden="true" /></div>
      <p className="text-sm leading-relaxed text-text-muted">Comece pelas suas contas. Você escolhe o que preencher e confere tudo antes de confirmar.</p>
      <button type="button" className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white hover:bg-emerald-700" onClick={() => { dismissOnboardingInvite(); router.push("/onboarding"); }}>Começar configuração <ArrowRight size={18} aria-hidden="true" /></button>
      <button type="button" className="w-full rounded-xl border border-border-divider px-4 py-3 text-sm hover:bg-bg-surface-hover" onClick={dismissOnboardingInvite}>Fazer mais tarde</button>
      <p className="text-xs text-text-muted">Você pode voltar pela opção Configuração inicial em Ajustes.</p>
    </div>
  </Modal>;
}
