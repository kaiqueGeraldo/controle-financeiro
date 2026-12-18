import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PlanningModalManager } from "@/components/modals/managers/planningModalManager";
import { PlanningProvider, usePlanningContext } from "@/contexts/planningContext";
import { PlanningModalProvider, usePlanningModals } from "@/contexts/modals/planningModalContext";
import { planningService } from "@/services/planningService";

vi.mock("@/contexts/userContext", () => ({ useUserContext: () => ({ user: {id:"synthetic"}, isLoading:false }) }));
vi.mock("@/hooks/useFinanceData", () => ({ useFinanceData: () => ({ categories: [], isLoading:false }) }));
vi.mock("@/contexts/toastContext", () => ({ useToast: () => ({ error:vi.fn() }) }));
vi.mock("@/services/planningService", () => ({
  planningService:{getByMonth:vi.fn(),copyFromPrevious:vi.fn(),create:vi.fn()},
}));
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

function Actions(){
  const { openCopyPlanning, openNewPlan } = usePlanningModals();
  const { dateRef } = usePlanningContext();
  return <>
    <button onClick={()=>openCopyPlanning(dateRef.getMonth()+1,dateRef.getFullYear())}>Importar</button>
    <button onClick={openNewPlan}>Novo</button>
    <PlanningModalManager/>
  </>;
}
function setup(date: Date) {
  return render(<PlanningModalProvider><PlanningProvider active={false} selectedMonth={date}>
    <Actions/>
  </PlanningProvider></PlanningModalProvider>);
}

test("confirma o mês de origem e o destino real na virada do ano", async () => {
  vi.mocked(planningService.copyFromPrevious).mockResolvedValueOnce({status:200,data:null});
  vi.mocked(planningService.getByMonth).mockResolvedValue({status:200,data:{items:[],incomeForecast:0}});
  setup(new Date(2027,0,1));
  fireEvent.click(screen.getByText("Importar"));
  expect(screen.getByRole("dialog").textContent).toMatch(/dezembro de 2026.*janeiro de 2027/i);
  fireEvent.click(screen.getByRole("button",{name:"Sim, Copiar"}));
  await waitFor(()=>expect(planningService.copyFromPrevious).toHaveBeenCalledExactlyOnceWith(1,2027));
});

test.each([[2028,2,"2028-02-29"],[2027,2,"2027-02-28"],[2027,4,"2027-04-30"],[2026,12,"2026-12-31"]] as const)(
  "novo item no período %i/%i informa o último vencimento permitido", (year,month,last)=>{
    setup(new Date(year, month-1, 1));
    fireEvent.click(screen.getByText("Novo"));
    const input=screen.getByLabelText("Vencimento") as HTMLInputElement;
    expect(input.min).toBe(last.slice(0,8)+"01");
    expect(input.max).toBe(last);
    fireEvent.change(input,{target:{value:"2029-01-01"}});
    expect(input.checkValidity()).toBe(false);
    fireEvent.change(input,{target:{value:last}});
    expect(input.checkValidity()).toBe(true);
  });

test("projeção da virada mantém cada mês separado e invalida resposta incompleta", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026,11,31,12));
  const get=vi.mocked(planningService.getByMonth);
  get.mockResolvedValueOnce({status:200,data:{incomeForecast:10.01,items:[]}})
    .mockResolvedValueOnce({status:200,data:{incomeForecast:20.02,items:[]}})
    .mockResolvedValueOnce({status:200,data:{incomeForecast:null as unknown as number,items:[]}})
    .mockResolvedValueOnce({status:200,data:{incomeForecast:0,items:[]}});
  const hook=renderHook(usePlanningContext,{wrapper:PlanningProvider});
  const advance=()=>act(async()=>{await vi.advanceTimersByTimeAsync(351);});
  await advance();
  expect(hook.result.current.incomeForecast).toBe(10.01);
  act(()=>hook.result.current.changeMonth(1));
  await advance();
  expect(hook.result.current.incomeForecast).toBe(20.02);
  act(()=>hook.result.current.changeMonth(1));
  await advance();
  expect(hook.result.current.error).toBeTruthy();
  act(()=>{void hook.result.current.refreshPlanning(true,false);});
  await advance();
  expect(hook.result.current.error).toBeNull();
  expect(hook.result.current.incomeForecast).toBe(0);
  expect(get.mock.calls.map(([month,year])=>[month,year])).toEqual([[12,2026],[1,2027],[2,2027],[2,2027]]);
});

test("resposta de uma gravação em janeiro não substitui fevereiro por janeiro", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027,0,31,12));
  vi.mocked(planningService.getByMonth).mockImplementation(async month => ({
    status: 200, data: { incomeForecast: month === 1 ? 111 : 222, items: [] },
  }));
  const hook = renderHook(usePlanningContext,{wrapper:PlanningProvider});
  const advance = () => act(async () => {await vi.advanceTimersByTimeAsync(351);});
  await advance();
  const januaryDone = hook.result.current.refreshPlanning;
  act(() => hook.result.current.changeMonth(1));
  await advance();
  expect(hook.result.current.incomeForecast).toBe(222);
  act(() => {void januaryDone();});
  await advance();
  expect(hook.result.current.dateRef.getMonth()).toBe(1);
  expect(hook.result.current.incomeForecast).toBe(222);
});

test.each(["Novo","Importar"])("%s mantém o diálogo durante o envio", async action => {
  vi.mocked(planningService.copyFromPrevious).mockImplementationOnce(()=>new Promise(()=>{}));
  vi.mocked(planningService.create).mockImplementationOnce(()=>new Promise(()=>{}));
  setup(new Date(2027,0,1));
  fireEvent.click(screen.getByText(action));
  if (action==="Importar") fireEvent.click(screen.getByText("Sim, Copiar"));
  else {
    fireEvent.change(screen.getByLabelText("Vencimento"),{target:{value:"2027-01-31"}});
    fireEvent.submit(screen.getByLabelText("Vencimento").closest("form")!);
    expect(planningService.create).toHaveBeenCalledTimes(1);
  }
  const close = screen.getByRole("button",{name:"Fechar modal"}) as HTMLButtonElement;
  expect(close.disabled).toBe(true);
  fireEvent.keyDown(document,{key:"Escape"});
  expect(screen.getByRole("dialog")).toBeTruthy();
});
