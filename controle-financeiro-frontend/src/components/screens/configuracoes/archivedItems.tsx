"use client";

import { ExpandablePanel } from "@/components/ui/expandablePanel";
import { accountService } from "@/services/accountService";
import { cardService } from "@/services/cardService";
import { Archive, ChevronDown, CreditCard, Landmark, LoaderCircle, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const sources = {
  account: {
    title: "Contas",
    empty: "Nenhuma conta arquivada.",
    success: "Conta reativada.",
    load: async (signal: AbortSignal) => {
      const { data } = await accountService.getPosition(signal);
      return data.accounts.filter(a => a.isArchived).map(a => ({ id: a.id, name: a.name }));
    },
    restore: (id: string) => accountService.setArchived(id, false),
  },
  card: {
    title: "Cartões",
    empty: "Nenhum cartão arquivado.",
    success: "Cartão reativado.",
    load: async (signal: AbortSignal) => {
      const { data } = await cardService.getAll(signal);
      return data.filter(c => c.archived).map(c => ({ id: c.id, name: c.name, digits: c.last4Digits }));
    },
    restore: (id: string) => cardService.setArchived(id, false),
  },
};

type Item = { id: string; name: string; digits?: string };

function ArchiveList({ kind }: { kind: keyof typeof sources }) {
  const source = sources[kind];
  const [items, setItems] = useState<Item[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const status = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const request = new AbortController();
    source.load(request.signal).then(rows => {
      if (!request.signal.aborted) setItems(rows);
    }).catch(() => {
      if (!request.signal.aborted) setError(true);
    });
    return () => request.abort();
  }, [source, attempt]);

  function reload() {
    setError(false);
    setItems(null);
    setAttempt(n => n + 1);
  }

  async function restore(id: string) {
    if (pending) return;
    setPending(id);
    setMessage("");
    try {
      await source.restore(id);
      setItems(rows => rows?.filter(row => row.id !== id) ?? null);
      setMessage(source.success);
    } catch {
      setMessage("Não foi possível confirmar a reativação. Confira a lista atualizada.");
      reload();
    } finally {
      setPending(null);
      if (document.activeElement === document.body) status.current?.focus();
    }
  }

  const Icon = kind === "account" ? Landmark : CreditCard;

  return (
    <section aria-label={source.title} className="min-w-0 px-4 py-4">
      <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-text-muted">
        {source.title}
        {items && <span className="rounded-md bg-bg-surface-hover px-2 py-0.5 tabular-nums">{items.length}</span>}
      </h3>
      <p tabIndex={-1} ref={status} role="status" className="mt-2 text-sm text-text-muted empty:m-0">{message}</p>
      {error ? (
        <div role="alert" className="mt-3 text-sm">
          Falha ao carregar a lista.{" "}
          <button type="button" className="underline" onClick={reload}>Tentar novamente</button>
        </div>
      ) : !items ? (
        <p role="status" className="mt-3 flex items-center gap-2 text-sm text-text-muted">
          <LoaderCircle aria-hidden size={16} className="motion-safe:animate-spin" /> Carregando…
        </p>
      ) : !items.length ? (
        <p className="mt-2 text-sm text-text-muted">{source.empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border-divider">
          {items.map(item => (
            <li key={item.id} className="flex items-center gap-3 py-3 last:pb-0">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-bg-surface-hover text-text-muted">
                <Icon size={18} aria-hidden />
              </span>
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <p className="text-sm font-semibold">{item.name}</p>
                {item.digits && <p className="text-xs tabular-nums text-text-muted">•••• {item.digits}</p>}
              </div>
              <button type="button" disabled={pending !== null} onClick={() => void restore(item.id)}
                aria-label={`Reativar ${item.name}${item.digits ? " · final " + item.digits : ""}`}
                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 text-sm font-semibold text-emerald-700 [.dark_&]:text-emerald-400 hover:bg-emerald-500/20 focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:opacity-60 motion-safe:transition-colors">
                {pending === item.id ? <LoaderCircle aria-hidden size={15} className="motion-safe:animate-spin" /> : <RotateCcw aria-hidden size={15} />}
                {pending === item.id ? "Reativando…" : "Reativar"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ArchivedItems() {
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const open = expanded === true;
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function followLink() {
      if (window.location.hash !== "#arquivados") return;
      setExpanded(true);
      trigger.current?.focus();
      trigger.current?.scrollIntoView?.({ block: "start" });
    }
    followLink();
    window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, []);
  return (
    <div className="rounded-2xl border border-border-divider bg-bg-surface">
      <button ref={trigger} id="arquivados" type="button" aria-expanded={open} aria-controls="arquivo-listas"
        className="flex w-full scroll-mt-28 items-center gap-4 rounded-2xl p-4 text-left font-semibold hover:bg-bg-surface-hover/50 focus-visible:outline-2 focus-visible:outline-emerald-500 motion-safe:transition-colors"
        onClick={() => setExpanded(value => !value)}>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-700 [.dark_&]:text-emerald-400">
          <Archive size={20} aria-hidden />
        </span>
        <span>Itens arquivados</span>
        <ChevronDown size={18} aria-hidden className={`ml-auto shrink-0 text-text-muted motion-safe:transition-transform motion-safe:duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      <ExpandablePanel id="arquivo-listas" open={open}>
          {expanded !== null && (
            <div className="divide-y divide-border-divider border-t border-border-divider">
              <ArchiveList kind="account" />
              <ArchiveList kind="card" />
            </div>
          )}
      </ExpandablePanel>
    </div>
  );
}
