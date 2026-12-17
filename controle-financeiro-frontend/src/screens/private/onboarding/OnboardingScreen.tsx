"use client";
import { ArrowLeft, ArrowRight, Ellipsis, Wallet, Landmark, CreditCard, ChartPie, Target, PiggyBank, CalendarDays, ClipboardCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useUser } from "@/hooks/useUser";
import { Modal } from "@/components/ui/modal";
import { newItem, sectionLabels, steps, type Interview, type Json, type SectionName } from "@/services/onboarding/model";
import { buttonClass, Field, fieldId, Grid } from "./Fields";
import { ItemEditor, type ConfirmChange } from "./ItemEditor";
import { AnswersReview, FinancialReview } from "./Review";
import { ReservationEditor } from "./ReservationEditor";
import { useOnboarding } from "./useOnboarding";

const guides = [
  [Wallet, "Vamos começar?", "Escolha a data dos saldos. Você vai revisar tudo antes de confirmar."],
  [Landmark, "Onde está seu dinheiro?", "Informe o saldo de cada conta, sem incluir investimentos."],
  [CreditCard, "Quais cartões você usa?", "Separe a fatura atual das próximas parcelas."],
  [ChartPie, "Onde você investe?", "Adicione uma posição por vez. Você pode deixar o custo em aberto."],
  [Target, "O que você quer alcançar?", "Escolha um valor para guardar ou uma quantidade para atingir."],
  [PiggyBank, "Já separou dinheiro para uma meta?", "A reserva reduz o disponível para gastar e mantém seu saldo total."],
  [CalendarDays, "O que vem pela frente?", "Adicione o que espera receber ou pagar. O saldo só muda na baixa."],
  [ClipboardCheck, "Tudo certo até aqui?", "Confira as respostas. Na próxima tela você confirma os valores."],
] as const;
const stepLabels = ["Contexto", "Contas", "Cartões e dívidas", "Investimentos", "Metas", "Reservas", "Previsões", "Revisão"];
export default function OnboardingScreen() {
  const { user, isLoading } = useUser();
  if (isLoading) return <p role="status" className="p-6">Carregando sua sessão…</p>;
  if (!user) return <div className="p-6"><p>Sua sessão terminou. O último rascunho salvo continua no servidor.</p><Link href="/auth" className={buttonClass}>Entrar para retomar</Link></div>;
  return <OwnerInterview key={user.id} owner={user.id} />;
}
function OwnerInterview({ owner }: { owner: string }) {
  const router = useRouter(); const { flow, state } = useOnboarding(owner);
  const [confirmation, setConfirmation] = useState<{ message: string; action: () => void; exit?: boolean } | null>(null);
  const title = useRef<HTMLHeadingElement>(null); const [focusPath, setFocusPath] = useState("");
  const draft = state.draft; const step = draft?.currentStep ?? "CONTEXT"; const index = steps.indexOf(step);
  const locked = state.busy || state.blocked || state.unknown || state.saveUnknown || !!state.prepareAttempt || !!state.prepared || !!state.receipt;
  const paused = state.session?.status === "SKIPPED" && !!state.session.payload;
  const [Icon, question, hint] = guides[index];
  const editing = draft && !state.receipt && !state.prepared && !state.prepareAttempt && !state.saveUnknown && !state.remote;
  const options = useRef<HTMLDetailsElement>(null);
  const confirm: ConfirmChange = (message, action) => setConfirmation({ message, action });
  useEffect(() => {
    const element = focusPath ? document.getElementById(fieldId(focusPath)) : title.current;
    if (element) {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      }
      element.focus(); element.scrollIntoView?.({ block: "nearest" }); }
  }, [step, focusPath, state.prepared, state.receipt]);
  useEffect(() => {
    if (!state.dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", beforeUnload); return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [state.dirty]);
  const edit = (next: Interview) => flow.edit(next);
  const exit = () => {
    if (state.dirty) setConfirmation({ message: "Há respostas ainda não salvas. Ao sair sem salvar, só o último rascunho confirmado poderá ser retomado.", action: () => router.push("/"), exit: true });
    else router.push("/");
  };
  const moveToIssue = (path: string) => {
    const section = path.split("/")[2]; const target = path.startsWith("/context") ? "CONTEXT" : path.startsWith("/reservationConfirmations") ? "ALLOCATIONS" : section?.toUpperCase();
    if (steps.includes(target as typeof steps[number])) flow.go(target as typeof steps[number]);
    setFocusPath(path);
  };
  const common = draft ? { draft, choices: state.choices, issues: state.issues } : null;
  return <div className="mx-auto w-full max-w-3xl space-y-5 p-4 pb-16 text-text-main sm:p-8">
    <header className="flex items-center justify-between gap-3">
      <button type="button" className="flex items-center gap-2 py-2 text-sm text-text-muted hover:text-text-main" disabled={state.busy} onClick={exit}>
        <ArrowLeft size={16} aria-hidden /> Dashboard
      </button>
      <h1 className="text-sm font-semibold">Configuração inicial</h1>
      {editing && !paused ? <details ref={options} className="relative"
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}
        onKeyDown={e => { if (e.key === "Escape") { e.currentTarget.open = false; e.currentTarget.querySelector("summary")?.focus(); } }}>
        <summary className="cursor-pointer list-none rounded-xl border border-border-divider p-2 hover:bg-bg-surface-hover" aria-label="Opções do rascunho"><Ellipsis size={20} /></summary>
        <div className="absolute right-0 z-20 mt-2 grid w-60 gap-1 rounded-2xl border border-border-divider bg-bg-surface p-2 text-sm shadow-xl [&>button]:rounded-lg [&>button]:p-3 [&>button]:text-left [&>button:hover]:bg-bg-surface-hover"
          onClick={() => { if (options.current) options.current.open = false; }}>
          <button type="button" disabled={locked} onClick={() => void flow.save()}>Salvar rascunho</button>
          <button type="button" disabled={locked} onClick={() => void flow.save("PAUSE").then(saved => { if (saved) router.push("/"); })}>Salvar e pausar</button>
          <button type="button" disabled={locked} onClick={() => void flow.recover()}>Consultar rascunho do servidor</button>
          <button type="button" className="text-rose-500" disabled={locked} onClick={() => confirm("Descartar todas as respostas salvas? Seus saldos não serão alterados.", () => { void flow.save("DISCARD"); })}>Descartar respostas</button>
        </div>
      </details> : <span />}
    </header>
    {state.loading && <p role="status">Carregando entrevista e cadastros existentes…</p>}
    {state.message && <div role="alert" className="rounded-xl border border-border-divider bg-bg-surface p-4">{state.message}</div>}
    {state.prepared && state.issues.length > 0 && <div role="alert" className="space-y-2 rounded-xl border border-red-500 p-4"><p>O servidor indicou campos para revisão. Consulte o resultado e cancele a revisão para corrigir as respostas.</p><ul className="list-inside list-disc">{state.issues.map((issue, i) => <li key={i}>{issue.message}</li>)}</ul></div>}
    {state.choicesError && <div role="alert" className="space-y-2 rounded-xl border border-border-divider p-4"><p>{state.choicesError}</p><button type="button" className={buttonClass} disabled={state.busy} onClick={() => void flow.reloadChoices()}>Carregar cadastros novamente</button></div>}
    {!state.loading && !state.session && !state.blocked && <button type="button" className={buttonClass} disabled={state.busy} onClick={() => void flow.load()}>Tentar carregar entrevista</button>}
    {state.receipt && draft && <><h2 ref={title} tabIndex={-1} className="text-xl font-semibold">Entrevista concluída</h2><p>Seus saldos iniciais foram registrados. Você pode fazer ajustes em cada área do app.</p><FinancialReview summary={state.receipt.summary} draft={draft} choices={state.choices} /><Link href="/" className={buttonClass + " inline-block"}>Entrar no dashboard</Link></>}
    {state.prepared && draft && !state.receipt && <><h2 ref={title} tabIndex={-1} className="text-xl font-semibold">{state.unknown ? "Confirmação pendente de verificação" : "Confira antes de registrar"}</h2>
      {state.unknown && <p role="status">O resultado ainda não foi confirmado. Uma falha de rede ou consulta sem recibo não prova que a operação falhou.</p>}
      <FinancialReview summary={state.prepared.summary} draft={draft} choices={state.choices} />
      <details><summary className="cursor-pointer">Conferir todas as respostas salvas</summary><AnswersReview draft={draft} choices={state.choices} /></details>
      <div className="flex flex-wrap gap-3"><button type="button" className={buttonClass + " bg-emerald-700 text-white!"} disabled={state.busy} onClick={() => void flow.confirm()}>{state.unknown ? "Repetir a mesma confirmação" : "Confirmar informações e registrar posições"}</button><button type="button" className={buttonClass} disabled={state.busy} onClick={() => void flow.recover()}>Consultar resultado</button><button type="button" className={buttonClass} disabled={state.busy} onClick={() => confirm("Cancelar esta revisão para corrigir as respostas? O servidor verificará se a confirmação já foi concluída. Isso não desfaz posições já registradas.", () => { void flow.cancel(); })}>Cancelar revisão para corrigir</button></div></>}
    {state.prepareAttempt && !state.prepared && !state.receipt && <section className="space-y-3 rounded-xl border border-border-divider p-4"><h2 ref={title} tabIndex={-1} className="text-xl font-semibold">Preparação pendente</h2><p>Consulte o servidor ou repita a mesma preparação. As respostas ficam preservadas enquanto o estado é verificado.</p><div className="flex flex-wrap gap-3"><button type="button" className={buttonClass} disabled={state.busy} onClick={() => void flow.recover()}>Consultar preparação</button><button type="button" className={buttonClass} disabled={state.busy} onClick={() => void flow.retryPrepare()}>Repetir a mesma preparação</button></div></section>}
    {state.saveUnknown && <section className="space-y-3 rounded-xl border border-border-divider p-4"><h2 className="font-semibold">Salvamento pendente de verificação</h2><p>Suas respostas continuam nesta tela. Consulte o servidor antes de salvar novamente.</p><button type="button" className={buttonClass} disabled={state.busy} onClick={() => void flow.recover()}>Verificar salvamento</button></section>}
    {state.remote && draft && <section className="space-y-4 rounded-xl border border-border-divider p-4" aria-label="Comparar rascunhos"><h2 className="text-xl font-semibold">Escolha após comparar</h2><div className="grid min-w-0 gap-4 lg:grid-cols-2"><div className="min-w-0"><h3 className="font-semibold">Suas respostas nesta tela</h3><AnswersReview draft={draft} choices={state.choices} /></div><div className="min-w-0"><h3 className="font-semibold">Último rascunho do servidor</h3>{state.remote.payload ? <AnswersReview draft={state.remote.payload} choices={state.choices} /> : <p>Respostas descartadas ou entrevista ainda não iniciada.</p>}</div></div><div className="flex flex-wrap gap-3"><button type="button" className={buttonClass} disabled={state.busy} onClick={() => confirm("Substituir as respostas desta tela pelo rascunho do servidor?", flow.useRemote)}>Usar respostas do servidor</button><button type="button" className={buttonClass} disabled={state.busy} onClick={() => confirm("Salvar suas respostas como nova versão sobre o rascunho comparado? Nenhuma mesclagem será feita; outra alteração concorrente ainda poderá causar conflito.", () => { void flow.saveLocalOverCompared(); })}>Salvar minhas respostas como nova versão</button></div></section>}
    {editing && common && paused && <section className="space-y-4 rounded-2xl border border-border-divider bg-bg-surface p-6">
      <h2 className="text-xl font-semibold">Continue de onde parou</h2>
      <p className="text-sm text-text-muted">Etapa {index + 1} de 8 · {stepLabels[index]}</p>
      <button type="button" className={buttonClass + " bg-emerald-700 text-white!"} disabled={locked} onClick={() => void flow.save("RESUME")}>Retomar entrevista</button>
    </section>}
    {editing && draft && common && !paused && <>
      <nav aria-label="Etapas da configuração">
        <ol className="flex gap-1.5">{steps.map((s, i) => <li className="min-w-0 flex-1" key={s}>
          <button type="button" disabled={locked} aria-current={step === s ? "step" : undefined}
            aria-label={`${i + 1}. ${stepLabels[i]}`} title={stepLabels[i]}
            className="group flex h-10 w-full flex-col items-center justify-center gap-1" onClick={() => { setFocusPath(""); flow.go(s); }}>
            <span className={`h-1.5 w-full rounded-full group-hover:bg-emerald-400 ${i <= index ? "bg-emerald-500" : "bg-border-divider"}`} />
            <span aria-hidden className="hidden max-w-full truncate text-xs text-text-muted sm:block">{["Início", "Contas", "Cartões", "Investir", "Metas", "Reservas", "Previsões", "Revisão"][i]}</span>
          </button>
        </li>)}</ol>
      </nav>
      {state.issues.length > 0 && <section role="alert" className="space-y-2 rounded-xl border border-red-500 p-4"><h2 className="font-semibold">Revise as informações indicadas</h2><p className="text-sm">Selecione um aviso para revisar o campo.</p><ul className="list-inside list-disc space-y-2">{state.issues.map((issue, i) => <li key={`${issue.path}:${i}`}><button type="button" className="text-left underline" disabled={locked} onClick={() => moveToIssue(issue.path)}>{stepLabels[issue.path.startsWith("/context") ? 0 : Math.max(0, steps.indexOf(issue.path.split("/")[2]?.toUpperCase() as typeof steps[number]))]}: {issue.message}</button></li>)}</ul></section>}
      <div className="flex items-center gap-3">
        <div className="rounded-2xl bg-emerald-500/10 p-3 text-emerald-500"><Icon aria-hidden size={24} /></div>
        <div>
          <h2 ref={title} tabIndex={-1} className="text-sm font-medium text-text-muted outline-none">Etapa {index + 1} de {steps.length}: {stepLabels[index]}</h2>
          <p className="text-xl font-bold sm:text-2xl">{question}</p>
        </div>
      </div>
      <p className="text-sm leading-relaxed text-text-muted">{hint}</p>
      {state.session?.mode === "COMPLEMENT" && index === 0 && <details className="text-sm text-text-muted">
        <summary className="cursor-pointer">Seus registros atuais serão preservados</summary>
        <p className="my-2">Vincule os cadastros abaixo para evitar duplicações.</p>
        <ul className="space-y-1 break-words">{state.choices.filter(c => c.kind !== "CATEGORY").map(c => <li key={c.id}>{c.label}</li>)}</ul>
      </details>}
      <fieldset disabled={locked || paused || !!state.remote} className="min-w-0 space-y-6 rounded-2xl border border-border-divider bg-bg-surface p-4 sm:p-6 disabled:opacity-75">
        {step === "CONTEXT" ? <ContextStep {...common} onChange={edit} /> : step === "REVIEW" ? <><AnswersReview draft={draft} choices={state.choices} /></> : <>
          <SectionStep key={step} name={step.toLowerCase() as SectionName} {...common} onChange={edit} confirm={confirm} />
          {step === "ALLOCATIONS" && <ReservationEditor previous={state.reviewForEditing} {...common} onChange={edit} confirm={confirm} />}
        </>}
      </fieldset>
      <footer className="flex flex-wrap items-center justify-between gap-3">
        {index > 0 && <button type="button" className="flex items-center gap-2 py-3 text-sm text-text-muted hover:text-text-main" disabled={locked} onClick={() => { setFocusPath(""); flow.go(steps[index - 1]); }}><ArrowLeft size={16} aria-hidden /> Voltar</button>}
        <span role="status" className="text-xs text-text-muted">{state.busy ? "Salvando…" : state.dirty ? "Avance para salvar" : state.session?.payload ? "Rascunho salvo" : ""}</span>
        <button type="button" className="ml-auto flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          disabled={locked} onClick={() => { setFocusPath(""); if (step === "REVIEW") void flow.prepare(); else void flow.save("SAVE", steps[index + 1]); }}>
          {step === "REVIEW" ? "Preparar revisão financeira" : "Continuar"} <ArrowRight size={16} aria-hidden />
        </button>
      </footer>
    </>}
    <Modal isOpen={confirmation !== null} title={confirmation?.exit ? "Sair da entrevista" : "Confirmar alteração"} onClose={() => { if (!state.busy) setConfirmation(null); }}><div className="space-y-4"><p>{confirmation?.message}</p><div className="flex flex-wrap gap-3"><button type="button" className={buttonClass} disabled={state.busy} onClick={() => { const action = confirmation?.action; setConfirmation(null); action?.(); }}>{confirmation?.exit ? "Sair sem salvar alterações" : "Confirmar alteração"}</button>{confirmation?.exit && <button type="button" className={buttonClass} onClick={() => { setConfirmation(null); void flow.save("PAUSE").then(saved => { if (saved) router.push("/"); }); }}>Salvar e sair</button>}<button type="button" className={buttonClass} onClick={() => setConfirmation(null)}>Continuar editando</button></div></div></Modal>
  </div>;
}
function ContextStep({ draft, issues, onChange }: { draft: Interview; issues: import("@/services/onboarding/model").Issue[]; onChange: (v: Interview) => void }) {
  const set = (key: string, v: Json | undefined) => { const context = { ...draft.context }; if (v === undefined) delete context[key]; else context[key] = v; onChange({ ...draft, context }); };
  return <div className="space-y-4"><Field label="Data dos saldos" path="/context/baseDate" type="date" value={draft.context.baseDate} onChange={v => set("baseDate", v)} issues={issues} />
    <Grid>
    <Field label="Nome preferido (opcional)" path="/context/preferredName" value={draft.context.preferredName} onChange={v => set("preferredName", v)} issues={issues} maxLength={80} />
    <Field label="Objetivo inicial (opcional)" path="/context/objective" value={draft.context.objective} onChange={v => set("objective", v)} issues={issues} maxLength={200} />
  </Grid><Field label="Não vou lançar de novo o que já entrou no saldo." path="/context/boundaryAcknowledged" type="checkbox" value={draft.context.boundaryAcknowledged} onChange={v => set("boundaryAcknowledged", v)} issues={issues} />
    <Field label="Deixei os investimentos fora do saldo em conta." path="/context/cashOnlyAcknowledged" type="checkbox" value={draft.context.cashOnlyAcknowledged} onChange={v => set("cashOnlyAcknowledged", v)} issues={issues} />
</div>;
}
function SectionStep({ name, draft, issues, choices, onChange, confirm }: { name: SectionName; draft: Interview; issues: import("@/services/onboarding/model").Issue[]; choices: import("@/services/onboarding/model").Choice[]; onChange: (v: Interview) => void; confirm: ConfirmChange }) {
  const section = draft.sections[name]; const path = `/sections/${name}`; const limits = { accounts: 50, cards: 20, investments: 50, goals: 100, allocations: 200, forecasts: 120 };
  const [expanded, setExpanded] = useState<string | null>(null);
  const update = (next: typeof section) => onChange({ ...draft, sections: { ...draft.sections, [name]: next } });
  return <div className="min-w-0 space-y-5"><Field label={`Resposta para ${sectionLabels[name].toLowerCase()}`} path={path + "/answer"} value={section.answer} issues={issues} options={[{ value: "UNANSWERED", label: "Ainda não respondi" }, { value: "PROVIDED", label: "Adicionar agora" }, { value: "NONE", label: name === "allocations" ? "Manter as reservas atuais" : "Nada a adicionar" }, ...(name === "accounts" ? [] : [{ value: "DEFERRED", label: "Decidir depois" }])]} onChange={v => {
    if (v !== "UNANSWERED" && v !== "PROVIDED" && v !== "NONE" && v !== "DEFERRED") return;
    const apply = () => {
      if (v === "PROVIDED" && !section.items.length) {
        const item = newItem(name);
        setExpanded(item.tempId);
        update({ answer: v, items: [item] });
      } else {
        update({ answer: v, items: v === "NONE" || v === "DEFERRED" ? [] : section.items });
      }
    };
    if (section.items.length && (v === "NONE" || v === "DEFERRED")) confirm("Esta resposta remove os itens desta etapa. Referências nas reservas serão conservadas para correção. Continuar?", apply); else apply();
  }} />

  {section.items.map((item, i) => <details key={item.tempId} open={(expanded ?? section.items.at(-1)?.tempId) === item.tempId}
    className="min-w-0 space-y-4 rounded-xl border border-border-divider bg-bg-base p-4">
    <summary className="cursor-pointer break-words font-semibold" onClick={e => {
      e.preventDefault();
      setExpanded(e.currentTarget.parentElement?.hasAttribute("open") ? "" : item.tempId);
    }}>{String(item.name || item.title || item.description || (sectionLabels[name] + " · " + (i + 1)))}</summary><ItemEditor name={name} item={item} path={`${path}/items/${i}`} draft={draft} choices={choices} issues={issues} confirm={confirm} onChange={next => update({ ...section, items: section.items.map(row => row.tempId === item.tempId ? next : row) })} /><button type="button" className={buttonClass} onClick={() => confirm("Remover este item do rascunho? Referências dependentes continuarão pendentes para correção.", () => update({ ...section, items: section.items.filter(row => row.tempId !== item.tempId) }))}>Remover item {i + 1}</button></details>)}
  {section.answer === "PROVIDED" && <button type="button" className={buttonClass} disabled={section.items.length >= limits[name]} onClick={() => {
    const item = newItem(name);
    setExpanded(item.tempId);
    update({ answer: "PROVIDED", items: [...section.items, item] });
  }}>+ Adicionar {({ accounts: "conta", cards: "cartão", investments: "investimento", goals: "meta", allocations: "reserva", forecasts: "previsão" })[name]}</button>}
  </div>;
}
