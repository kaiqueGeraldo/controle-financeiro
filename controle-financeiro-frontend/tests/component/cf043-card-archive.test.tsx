import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { useCards } from "@/hooks/useCards";

import { cardService, type CreditCard } from "@/services/cardService";

const state=vi.hoisted(()=>({privacy:false,refresh:vi.fn().mockResolvedValue(undefined)}));
vi.mock("@/hooks/useUser",()=>({useUser:()=>({user:{id:"cf032-owner",privacyMode:state.privacy},isLoading:false})}));
vi.mock("@/hooks/useFinanceData",()=>({useFinanceData:()=>({accounts:[],categories:[],refresh:state.refresh})}));
vi.mock("next/image",()=>({default:(props:React.ImgHTMLAttributes<HTMLImageElement>)=>createElement("img",props)}));

const card:CreditCard={id:"card",name:"Sintético",last4Digits:"4242",limit:1000,
  closingDay:20,dueDay:27,color:"#111",brand:"VISA",currentInvoiceValue:50,
  committedLimit:344,availableLimit:656,creditBalance:0};
beforeEach(()=>{state.privacy=false;vi.restoreAllMocks();});


test("o resumo ativo exclui arquivados e suas faturas permanecem disponíveis separadamente",async()=>{
  const get=vi.spyOn(cardService,"getAll").mockResolvedValue({status:200,data:[card,{...card,id:"b",archived:true}]});
  const patch=vi.spyOn(cardService,"setArchived").mockResolvedValue({status:204,data:undefined});
  const {result}=renderHook(()=>useCards());
  await waitFor(()=>expect(result.current.summary).toEqual({totalLimit:1000,totalInvoice:50,available:656}));
  expect(result.current.activeCards).toEqual([card]);
  expect(result.current.archivedCards).toEqual([{...card,id:"b",archived:true}]);
  get.mockResolvedValue({status:200,data:[card,{...card,id:"b",archived:false}]});
  await act(async()=>result.current.setArchived("b",false));
  expect(patch).toHaveBeenCalledWith("b",false);
  await waitFor(()=>expect(result.current.summary).toEqual({totalLimit:2000,totalInvoice:100,available:1312}));
});

test("uma falha de rede não remove o cartão nem apaga sua fatura",async()=>{
  vi.spyOn(cardService,"getAll").mockResolvedValue({status:200,data:[card]});
  vi.spyOn(cardService,"setArchived").mockRejectedValue(new Error("offline"));
  const {result}=renderHook(()=>useCards());
  await waitFor(()=>expect(result.current.cards).toEqual([card]));
  await expect(result.current.setArchived(card.id,true)).rejects.toThrow("offline");
  expect(result.current.cards).toEqual([card]);
  expect(result.current.summary.totalInvoice).toBe(50);
});

test("atualização em segundo plano substitui a primeira leitura e libera os totais", async () => {
  let finish!: (value: { status: number; data: CreditCard[] }) => void;
  vi.spyOn(cardService, "getAll")
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValue({ status: 200, data: [card] });
  const { result } = renderHook(() => useCards());
  expect(result.current.isLoading).toBe(true);
  await act(async () => { await result.current.refreshAll(false); });
  expect(result.current.isLoading).toBe(false);
  expect(result.current.summary.totalInvoice).toBe(50);
  await act(async () => { finish({ status: 200, data: [] }); });
  expect(result.current.summary.totalInvoice).toBe(50);
});
