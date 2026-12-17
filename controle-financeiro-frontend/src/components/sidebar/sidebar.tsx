"use client";

import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { useAuthModals } from "@/contexts/modals/authModalContext";
import { useSidebar } from "@/hooks/useSidebar";
import { SidebarFooter } from "./footer";
import { SidebarNavLinks } from "./navLinks";
import { OverlayMobile } from "./overlayMobile";
import { SidebarUserProfile } from "./userProfile";
export function Sidebar() {
  const { sidebarOpen, setSidebarOpen } = useSidebar();
  const { openLogout } = useAuthModals();
  const closeButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useLayoutEffect(() => {
    if (!sidebarOpen) {
      if (wasOpen.current) document.getElementById("main-navigation-trigger")?.focus();
      wasOpen.current = false;
      return;
    }

    wasOpen.current = true;
    closeButton.current?.focus();
    const desktop = window.matchMedia("(min-width: 80rem)");
    const resetOnDesktop = () => {
      if (desktop.matches) setSidebarOpen(false);
    };
    resetOnDesktop();
    desktop.addEventListener("change", resetOnDesktop);
    return () => desktop.removeEventListener("change", resetOnDesktop);
  }, [sidebarOpen, setSidebarOpen]);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      setSidebarOpen(false);
    }
    if (event.key !== "Tab") return;
    const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:enabled, a[href]");
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.target === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
  
  return (
    <>
      {sidebarOpen && <OverlayMobile onClose={() => setSidebarOpen(false)} />}

      <aside
        id="main-navigation"
        role={sidebarOpen ? "dialog" : undefined}
        aria-modal={sidebarOpen || undefined}
        onKeyDown={sidebarOpen ? handleKeyDown : undefined}
        aria-label="Navegação principal"
        className={`
          fixed xl:relative z-50 xl:z-40 h-full w-72
          bg-bg-surface border-r border-border-divider
          flex flex-col transition-transform duration-300 ease-in-out
          ${sidebarOpen ? "translate-x-0" : "-translate-x-full invisible xl:visible xl:translate-x-0"}
        `}
      >
        {sidebarOpen && (
          <button
            ref={closeButton}
            type="button"
            aria-label="Fechar menu de navegação"
            onClick={() => setSidebarOpen(false)}
            className="absolute top-1 right-1 rounded-lg p-2 text-text-main xl:hidden"
          >
            <X size={20} />
          </button>
        )}
        <SidebarUserProfile />

        {/* Links de Navegação */}
        <div className="flex-1 overflow-y-auto custom-scroll py-2">
          <SidebarNavLinks />
        </div>

        {/* Footer com Config e Logout */}
        <SidebarFooter onLogout={() => { setSidebarOpen(false); openLogout(); }} />
      </aside>
    </>
  );
}
