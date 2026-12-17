import {expect,test,type Page} from "@playwright/test";
import {mkdir,writeFile} from "node:fs/promises";
import path from "node:path";
import {registerSyntheticUser,syntheticUser} from "./support/synthetic-auth";
import {textGeometryDiagnostic,textPaintRaster} from './support/text-geometry-diagnostic';
import {textGeometry,type TextPaintSample} from "./support/text-geometry";
import {setCivilDateOnly} from "./support/civil-date-clock";
const dir=process.env.CF_REVIEW_EVIDENCE!;
const ns=process.env.CF_E2E_NAMESPACE!;
// Opt-in investigation: metadata only, no auth headers or response bodies.
test.beforeEach(async ({page}, info) => {
 if(process.env.CF_RVA03_DIAGNOSTICS!=="1" || !info.title.includes("pagamento 120")) return;
 const events:unknown[]=[];
 const name="rva03-payment120-events.json";
 page.on("console", message=>{if(message.text().includes("RVA03"))events.push({event:"console",text:message.text()});});
 page.on("pageerror", error=>events.push({event:"pageerror",message:error.message}));
 page.on("request", request=>{if(request.url().includes("/api/"))events.push({event:"request",method:request.method(),url:new URL(request.url()).pathname+new URL(request.url()).search});});
 page.on("requestfinished", request=>{if(request.url().includes("/api/"))events.push({event:"finished",url:new URL(request.url()).pathname+new URL(request.url()).search});});
 page.on("requestfailed", request=>events.push({event:"failed",url:new URL(request.url()).pathname,failure:request.failure()?.errorText}));
 page.on("response", response=>{if(response.url().includes("/api/"))events.push({event:"response",url:new URL(response.url()).pathname+new URL(response.url()).search,status:response.status()});});
 info.attachments.push({name:"RVA03 metadata",path:path.join(dir,name),contentType:"application/json"});
 await page.exposeFunction("saveRva03",async()=>writeFile(path.join(dir,name),JSON.stringify(events,null,2)));
});
test.afterEach(async ({page},info)=>{
 if(process.env.CF_RVA03_DIAGNOSTICS!=="1" || !info.title.includes("pagamento 120"))return;
 await page.evaluate(async()=>{
   await (window as unknown as {saveRva03:()=>Promise<void>}).saveRva03();
 });
});
async function start(page:Page,suffix:string){
 // RVA-03: this journey requires a fixed civil date, with native animation timing across navigation.
 if(suffix.startsWith("goal-card-") || suffix==="payment" || suffix==="coverage")await setCivilDateOnly(page,new Date("2027-01-15T12:00:00Z"));
 else await page.clock.setFixedTime(new Date("2027-01-15T12:00:00Z"));
 await registerSyntheticUser(page,syntheticUser("A",`${ns}-${suffix}`));
}
async function post(page:Page,url:string,data:unknown){
 // Synthetic fixtures explicitly serialize the new opening contract; legacy commands retain their transport.
 if(url==="/investments"&&data&&typeof data==="object"){
   const payload={...data} as Record<string,unknown>;
   for(const field of ["openingQuantity","openingCost","openingValue"])if(payload[field]!=null)payload[field]=String(payload[field]);
   data=payload;
 }
 const r=await page.request.post(`/api${url}`,{data});expect(r.ok(),await r.text()).toBe(true);return (await r.text())?r.json():null;
}
async function json(page:Page,url:string){const r=await page.request.get(`/api${url}`);expect(r.ok(),await r.text()).toBe(true);return r.json();}

test("SAN-RVA proporcional após compensação pela UI e remanescente encerrado após reload",async({page})=>{
 await start(page,"residuals");
 const a=await post(page,"/accounts",{name:"RVA banco",type:"CHECKING",initialBalance:1000,color:"#10b981"});
 const asset=await post(page,"/investments",{ticker:"RVATOTAL",name:"Referência preservada",type:"STOCK",openingQuantity:3,openingCost:3,openingValue:1,valuationDate:"2027-01-10",valuationSource:"USER_PROVIDED"});
 const op=async(investmentId:string,type:string,quantity:number,price:number)=>post(page,"/investments/operation",{investmentId,type,quantity,price,fees:0,date:"2027-01-15",accountId:a.id});
 await op(asset.id,"SELL",1,1);await op(asset.id,"DIVIDEND",1,1);
 await page.goto("/investimentos");await page.getByText("RVATOTAL",{exact:true}).click();
 await page.getByText("Dividendo",{exact:true}).locator("xpath=../../..").getByRole("button",{name:"Compensar operação",exact:true}).click();
 const modal=page.getByRole("dialog",{name:"Compensar operação",exact:true});
 await modal.getByLabel("Motivo",{exact:true}).fill("Cancelamento sem nova avaliação");await modal.getByLabel("Taxas devolvidas",{exact:true}).fill("0");
 const corrected=page.waitForResponse(r=>r.url().endsWith("/corrections")&&r.request().method()==="POST");
 await modal.getByRole("button",{name:"Confirmar compensação",exact:true}).click();expect((await corrected).ok()).toBe(true);
 await op(asset.id,"SELL",1,1);await page.reload();
 let position=(await json(page,"/investments")).find((i:{id:string})=>i.id===asset.id);
 expect([position.quantity,position.totalCost,position.valuationAmount,position.valuationBasis,position.valuationDate,position.valuationSource]).toEqual([1,1,0.33,"TOTAL","2027-01-10","USER_PROVIDED"]);
 await page.getByText("RVATOTAL",{exact:true}).click();await expect(page.getByRole("region",{name:"Compensações registradas"})).toContainText("Cancelamento sem nova avaliação");
 await op(asset.id,"SELL",1,1);
 const unknown=await post(page,"/investments",{ticker:"RVAUNKNOWN",name:"Custo histórico desconhecido",type:"STOCK",openingQuantity:10});
 await op(unknown.id,"SELL",10,25);await page.reload();
 position=(await json(page,"/investments")).find((i:{id:string})=>i.id===unknown.id);
 expect([position.quantity,position.totalCost,position.valuationAmount]).toEqual([0,0,0]);expect(position.valuationSource).toBeNull();
 const historical=await json(page,`/investments/${unknown.id}/history`);expect(historical[0].costDelta).toBeNull();expect(historical[0].realizedResult).toBeNull();
 await page.goto("/resumo-anual");await page.reload();
 const report=await json(page,"/annual-summary?year=2027");expect([report.investments.totalCost,report.investments.totalValue]).toEqual([0,0]);expect(report.investments.valuationComplete).toBe(true);expect(report.balance.investmentResult).toBeNull();
 await expect(page.getByRole("heading",{name:"Posição atual de investimentos",exact:true})).toBeVisible();
 expect((await json(page,"/accounts")).find((i:{id:string})=>i.id===a.id).balance).toBe(1253);
 await writeFile(path.join(dir,"rva-financeiro.json"),JSON.stringify({position,historical,report},null,2));
});

test("SAN-E27 provento bruto e retenção pela UI conciliam caixa líquido e XLSX",async({page})=>{
 await start(page,"net-cash");
 const a=await post(page,"/accounts",{name:"SAN caixa proventos",type:"CHECKING",initialBalance:1000,color:"#10b981"});
 await post(page,"/investments",{ticker:"SANCASH",name:"Provento líquido",type:"STOCK",openingQuantity:10,openingCost:200,openingValue:250,valuationDate:"2027-01-15",valuationSource:"USER_PROVIDED"});
 await page.goto("/investimentos");await page.getByText("SANCASH",{exact:true}).click();await page.getByRole("button",{name:"Aportar",exact:true}).click();
 const modal=page.getByRole("dialog",{name:"SANCASH - Operação",exact:true});
 await modal.getByRole("button",{name:"Proventos",exact:true}).click();
 await modal.getByLabel("Valor bruto do provento (antes de retenções)").fill("10");await modal.getByLabel("Taxas / retenções").fill("1");await modal.getByLabel("Conta",{exact:true}).selectOption(a.id);
 await expect(modal.getByText(/A conta recebe apenas o líquido/)).toContainText("9,00");
 const response=page.waitForResponse(r=>r.url().endsWith("/investments/operation")&&r.request().method()==="POST");
 await modal.getByRole("button",{name:"Confirmar Operação",exact:true}).click();expect((await response).ok()).toBe(true);
 await page.goto("/extrato");await page.reload();
 const rows=(await json(page,"/transactions?month=1&year=2027&size=100")).content;
 const dividend=rows.find((t:{origin:string})=>t.origin==="INVESTMENT_DIVIDEND");const fee=rows.find((t:{origin:string})=>t.origin==="INVESTMENT_FEE");
 expect([dividend.amount,dividend.cashAmount,dividend.cashDelta]).toEqual([10,9,9]);expect([fee.amount,fee.cashAmount,fee.cashDelta]).toEqual([1,0,0]);
 expect((await json(page,"/accounts")).find((v:{id:string})=>v.id===a.id).balance).toBe(1009);
 const cash=await json(page,"/transactions/summary?month=1&year=2027");expect([cash.entries,cash.exits,cash.balance]).toEqual([null,null,null]);expect([Number(cash.observed.entries),Number(cash.observed.exits),Number(cash.observed.balance)]).toEqual([9,0,9]);expect(cash.coverage.state).toBe("PARTIAL");
 await expect(page.getByText("Bruto: R$ 10,00",{exact:true})).toBeVisible();await expect(page.getByText("Bruto: R$ 1,00",{exact:true})).toBeVisible();
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await page.getByText("Proventos: SANCASH",{exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,`san-e27-extrato-${width}.png`),animations:"disabled"});}
 const download=page.waitForEvent("download");await page.getByRole("button",{name:"Exportar período",exact:true}).click();await (await download).saveAs(path.join(dir,"san-e27-caixa.xlsx"));
 await writeFile(path.join(dir,"san-e27-cash.json"),JSON.stringify({dividend,fee,cash},null,2));
 await page.goto("/");await page.reload();
 const recent=page.getByRole("heading",{name:"Extrato Recente",exact:true}).locator("..");
 await expect(recent.getByText(/\+\s*R\$\s*9,00/)).toBeVisible();
 await expect(recent.getByText("Bruto: R$ 10,00",{exact:true})).toBeVisible();
 await expect(recent.getByText(/\+\s*R\$\s*10,00/)).toHaveCount(0);
});

for(const payment of [20,120])test(`SAN-BC-card compra, exclusão e reembolso após pagamento ${payment} pela UI`,async({page})=>{
 await start(page,`goal-card-${payment}`);
 const a=await post(page,"/accounts",{name:"SAN banco cartão",type:"CHECKING",initialBalance:1000,color:"#10b981"});
 const c=await post(page,"/cards",{name:`SAN cartão ${payment}`,last4Digits:"4242",limit:1000,closingDay:20,dueDay:28,brand:"VISA",color:"#7c3aed"});
 let paymentPosts=0;
 page.on("request",request=>{if(request.method()==="POST"&&request.url().endsWith(`/cards/${c.id}/pay`))paymentPosts++;});
 const g=await post(page,"/goals",{title:`SAN meta cartão ${payment}`,targetValue:1000,deadline:"2028-01-01",type:"MONETARY",useChecklist:true,color:"BLUE"});
 const name=`SAN compra cartão ${payment}`;
 await page.goto("/metas");await page.getByText(g.title,{exact:true}).click();await page.getByRole("button",{name:/Adicionar.*item/i}).click();
 await page.getByPlaceholder("Nome do item (ex: Processador)").fill(name);await page.getByPlaceholder(/Valor|Estimado|Preço/i).fill("120");
 const added=page.waitForResponse(r=>r.url().endsWith(`/goals/${g.id}/items`)&&r.request().method()==="POST");await page.getByRole("button",{name:"Adicionar",exact:true}).click();expect((await added).ok()).toBe(true);
 await page.reload();await page.getByText(g.title,{exact:true}).click();await page.getByRole("button",{name:`Comprar ${name}`,exact:true}).click();
 await page.locator("select").filter({has:page.locator(`option[value="CARD_${c.id}"]`)}).selectOption(`CARD_${c.id}`);
 const bought=page.waitForResponse(r=>r.url().endsWith("/purchase")&&r.request().method()==="PATCH");await page.getByRole("button",{name:"Confirmar",exact:true}).click();expect((await bought).ok()).toBe(true);
 await page.goto("/cartoes");await page.getByRole("button",{name:`Ver fatura de ${c.name}, final 4242`}).click();
 await page.getByRole("dialog",{name:`${c.name} •••• 4242`}).getByRole("button",{name:/^(Pagar|Adiantar)/}).click();
 const pay=page.getByRole("dialog",{name:`Pagar Fatura - ${c.name}`,exact:true});await pay.getByRole("button",{name:"Adiantamento",exact:true}).click();await pay.getByLabel("Valor do Pagamento").fill(String(payment));await pay.getByLabel("Pagar com").selectOption(a.id);
 const paid=page.waitForResponse(r=>r.url().endsWith(`/cards/${c.id}/pay`)&&r.request().method()==="POST");await pay.getByRole("button",{name:"Confirmar Pagamento",exact:true}).click();expect((await paid).ok()).toBe(true);await expect(pay).toHaveCount(0);
 await page.goto("/metas");await page.getByText(g.title,{exact:true}).click();await page.getByRole("button",{name:"Deletar Meta",exact:true}).click();
 const deleted=page.waitForResponse(r=>r.url().endsWith(`/goals/${g.id}`)&&r.request().method()==="DELETE");await page.getByRole("dialog",{name:"Excluir Meta",exact:true}).getByRole("button",{name:"Excluir",exact:true}).click();expect((await deleted).status()).toBe(204);
 await page.reload();const history=page.getByRole("region",{name:"Histórico de compras"});await expect(history.getByText(name,{exact:true})).toBeVisible();
 const refunded=page.waitForResponse(r=>r.url().endsWith("/refund")&&r.request().method()==="POST");await history.getByRole("button",{name:"Reembolsar compra",exact:true}).click();expect((await refunded).ok()).toBe(true);
 await page.reload();await expect(history.getByText("Reembolsada",{exact:true})).toBeVisible();
 const invoice=await json(page,`/cards/${c.id}/invoice?month=1&year=2027`);expect(invoice.payableAmount).toBe(0);
 expect((await json(page,"/cards")).find((v:{id:string})=>v.id===c.id).creditBalance).toBe(payment);
 expect(paymentPosts).toBe(1);
 expect((await json(page,"/accounts")).find((v:{id:string})=>v.id===a.id).balance).toBe(1000-payment);
 const fact=(await json(page,"/goals/purchases"))[0];const retry=await page.request.post(`/api/goals/items/${fact.itemId}/refund`);expect(retry.status()).toBe(400);
 expect((await json(page,"/accounts")).find((v:{id:string})=>v.id===a.id).balance).toBe(1000-payment);
 expect((await json(page,"/cards")).find((v:{id:string})=>v.id===c.id).creditBalance).toBe(payment);
 await writeFile(path.join(dir,`san-b-card-${payment}.json`),JSON.stringify({invoice,fact},null,2));
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await history.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,`san-b-card-${payment}-${width}.png`),animations:"disabled"});}
});

test("SAN-BC-replace substituição pela UI preserva venda original e recalcula custo dependente",async({page})=>{
 await start(page,"replacement");
 const a=await post(page,"/accounts",{name:"SAN banco substituição",type:"CHECKING",initialBalance:1000,color:"#10b981"});
 const i=await post(page,"/investments",{ticker:"SANREPLACE",name:"Cadeia corrigida",type:"STOCK",openingQuantity:0,openingCost:0});
 await post(page,"/investments/operation",{investmentId:i.id,type:"BUY",quantity:20,price:10,fees:2,date:"2027-01-15",accountId:a.id});
 await post(page,"/investments/operation",{investmentId:i.id,type:"SELL",quantity:5,price:15,fees:1,date:"2027-01-15",accountId:a.id});
 await page.goto("/investimentos");await page.getByText("SANREPLACE",{exact:true}).click();
 await page.getByText("Compra",{exact:true}).locator("xpath=../../..").getByRole("button",{name:"Compensar operação",exact:true}).click();
 const modal=page.getByRole("dialog",{name:"Compensar operação",exact:true});await modal.getByLabel("Motivo",{exact:true}).fill("Aquisição corrigida com venda dependente");
 await modal.getByLabel("Taxas devolvidas",{exact:true}).fill("2");await modal.getByLabel("Registrar operação substituta").check();await modal.getByLabel("Quantidade corrigida").fill("20");await modal.getByLabel("Preço corrigido").fill("8");await modal.getByLabel("Taxas da substituição").fill("2");
 const response=page.waitForResponse(r=>r.url().endsWith("/corrections")&&r.request().method()==="POST");await modal.getByRole("button",{name:"Confirmar compensação",exact:true}).click();const result=await response;expect(result.ok(),await result.text()).toBe(true);const receipt=await result.json();
 await page.reload();await page.getByText("SANREPLACE",{exact:true}).click();await expect(page.getByRole("region",{name:"Compensações registradas"})).toContainText("Aquisição corrigida com venda dependente");
 const position=(await json(page,"/investments")).find((v:{id:string})=>v.id===i.id);expect(position.quantity).toBe(15);expect(position.totalCost).toBe(121.5);
 expect((await json(page,"/accounts")).find((v:{id:string})=>v.id===a.id).balance).toBe(912);expect([receipt.cashDelta,receipt.realizedDelta]).toEqual([40,10]);
 const original=await json(page,`/investments/${i.id}/history`);expect(original).toHaveLength(2);expect(original.find((v:{type:string})=>v.type==="SELL").costDelta).toBe(50.5);
 await writeFile(path.join(dir,"san-c2-replacement.json"),JSON.stringify({position,receipt,original},null,2));
 for(const width of [360,768,1440]){
   await page.setViewportSize({width,height:900});
   const history=page.getByRole("region",{name:"Compensações registradas"});
   await expect(history.locator("..")).toHaveCSS("opacity","1");
   await history.scrollIntoViewIfNeeded();await expect(history).toBeInViewport();
   await page.screenshot({path:path.join(dir,`san-c2-replace-${width}.png`),animations:"disabled"});
 }
});

test("SAN-E2 arquivar pela UI, posição datada em outro ano e exportar transferência",async({page})=>{
 await start(page,"report-position");
 const archived=await post(page,"/accounts",{name:"SAN conta arquivada",type:"CHECKING",initialBalance:1000,color:"#10b981"});
 const a=await post(page,"/accounts",{name:"SAN origem ativa",type:"CHECKING",initialBalance:1000,color:"#10b981"});
 const b=await post(page,"/accounts",{name:"SAN destino ativo",type:"CHECKING",initialBalance:0,color:"#3b82f6"});
 await page.goto("/contas");await page.getByRole("button",{name:`Opções da conta ${archived.name}`}).click();
 await page.getByRole("menuitem",{name:"Arquivar",exact:true}).click();
 const response=page.waitForResponse(r=>r.url().endsWith(`/accounts/${archived.id}/archive`)&&r.request().method()==="PATCH");
 await page.getByRole("dialog",{name:"Arquivar Conta"}).getByRole("button",{name:"Arquivar Conta",exact:true}).click();
 expect((await response).ok()).toBe(true);await page.reload();
 await page.getByRole('button',{name:'Sobre as contas arquivadas'}).click();await expect(page.getByRole("region",{name:"Posição de contas arquivadas"})).toContainText("SAN conta arquivada");
 expect((await json(page,"/accounts")).some((v:{id:string})=>v.id===archived.id)).toBe(false);
 const p=await json(page,"/accounts/position");expect(p.totalBalance).toBe("2000.00");expect(p.archivedBalance).toBe("1000.00");
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await page.screenshot({path:path.join(dir,`san-e2-contas-${width}.png`),fullPage:true,animations:"disabled"});}
 await post(page,"/investments",{ticker:"SANDATE",name:"Avaliação datada",type:"STOCK",openingQuantity:20,openingCost:200,openingValue:500,valuationDate:"2027-01-10",valuationSource:"USER_PROVIDED"});
 await post(page,"/investments",{ticker:"SANUNKNOWN",name:"Posição sem avaliação conhecida",type:"STOCK",openingQuantity:1,openingCost:10});
 await page.goto("/resumo-anual");await page.getByRole("button",{name:"Ano anterior",exact:true}).click();
 await expect(page.getByText(/Não representa fechamento de 2026/)).toBeVisible();
 await expect(page.getByText(/Avaliação: 10\/01\/2027 · Origem: USER_PROVIDED/)).toBeVisible();
 await expect(page.getByText("Posição sem avaliação conhecida",{exact:true})).toBeVisible();
 const annual=await json(page,"/annual-summary?year=2026");
 expect(annual.investments.totalValue).toBeNull();expect(annual.investments.valuationAsOf).toBe("2027-01-15");
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await page.getByText("Posição atual de investimentos",{exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,`san-e2-anual-${width}.png`),fullPage:true,animations:"disabled"});}
 const c=await post(page,"/cards",{name:"SAN consumo fora do filtro",last4Digits:"4242",limit:1000,closingDay:20,dueDay:28,brand:"VISA",color:"#7c3aed"});
 const categories=await json(page,"/categories?type=EXPENSE");
 await post(page,"/cards/transaction",{cardId:c.id,categoryId:categories[0].id,description:"SAN compra cartão",amount:100,date:"2027-01-10",totalInstallments:1});
 await post(page,"/transactions",{description:"SAN transferência filtrada",amount:200,date:"2027-01-15",type:"TRANSFER",accountId:a.id,destinationAccountId:b.id,isPaid:true,fee:0});
 await page.goto("/extrato");
 const summaryResponse=page.waitForResponse(r=>r.url().includes("/transactions/summary?")&&r.url().includes("type=TRANSFER"));
 await page.getByRole("button",{name:"Transferências",exact:true}).click();
 const summary=await (await summaryResponse).json();expect([summary.entries,summary.exits,summary.balance]).toEqual([null,null,null]);expect([Number(summary.observed.entries),Number(summary.observed.exits),Number(summary.observed.balance)]).toEqual([0,0,0]);
 await expect(page.getByText("SAN transferência filtrada",{exact:true})).toHaveCount(2);
 const exported=page.waitForResponse(r=>r.url().includes("/transactions/export?")&&r.url().includes("type=TRANSFER"));
 const download=page.waitForEvent("download");await page.getByRole("button",{name:"Exportar período",exact:true}).click();
 expect((await exported).ok()).toBe(true);await (await download).saveAs(path.join(dir,"san-e2-transferencias.xlsx"));
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await page.screenshot({path:path.join(dir,`san-e2-filtro-${width}.png`),fullPage:true,animations:"disabled"});}
 await page.reload();await page.getByRole("button",{name:"Lançar",exact:true}).click();
 const modal=page.getByRole("dialog",{name:"Nova Transação",exact:true});
 await expect(modal.getByLabel("Conta do lançamento").locator("option",{hasText:archived.name})).toHaveCount(0);
 await writeFile(path.join(dir,"san-e2-position.json"),JSON.stringify({position:p,annual,summary},null,2));
});

test("SAN-E2-visual motivo de indisponibilidade legível em 360, 768 e 1440",async({page})=>{
 await start(page,"unknown-visual");
 await post(page,"/investments",{ticker:"SANVIS",name:"Avaliação desconhecida",type:"STOCK",openingQuantity:10,openingCost:200});
 await page.goto("/investimentos");
 const reason=page.getByText("Custo ou avaliação indisponível",{exact:true});await expect(reason).toBeVisible();
 for(const width of [360,768,1440]){
   await page.setViewportSize({width,height:900});await reason.scrollIntoViewIfNeeded();
   await expect(reason).toHaveCount(1);
   let last:Awaited<ReturnType<typeof textGeometry>>|null=null,observedAt:string|null=null,probeError:unknown=null,paintSample:TextPaintSample|null=null;
   try {
     await expect.poll(async()=>{
       try {paintSample=null;const value=await textGeometry(reason,"Custo ou avaliação indisponível",sample=>{paintSample=sample;});probeError=null;last=value;observedAt=new Date().toISOString();return value;}
       catch(error){probeError=error;throw error;}
     }).toMatchObject({ok:true});
   } finally {
     await writeFile(path.join(dir,'san-e2-diagnosis-'+width+'.json'),JSON.stringify({...await textGeometryDiagnostic(reason,width,last,probeError,observedAt),raster:await textPaintRaster(page,paintSample)},null,2));
   }
   await writeFile(path.join(dir,`san-e2-geometry-${width}.json`),JSON.stringify(await textGeometry(reason,"Custo ou avaliação indisponível"),null,2));
   await page.screenshot({path:path.join(dir,`san-e2-investimentos-${width}.png`),animations:"disabled"});
 }
});

test("SAN-D2 previsão, baixa, transferência atômica e estorno parcial/total pela UI",async({page})=>{
 await start(page,"commands");
 const a=await post(page,"/accounts",{name:`${ns}-origem`,type:"CHECKING",initialBalance:1000,color:"#10b981"});
 const b=await post(page,"/accounts",{name:`${ns}-destino`,type:"CHECKING",initialBalance:100,color:"#3b82f6"});
 const categories=await json(page,"/categories?type=EXPENSE");
 const rows=async()=> (await json(page,"/transactions?month=1&year=2027&size=100")).content;
 const accountBalance=async(id:string)=>(await json(page,"/accounts")).find((v:{id:string})=>v.id===id).balance;
 await page.goto("/extrato");
 async function create(description:string,forecast:boolean,transfer=false){
   await page.getByRole("button",{name:"Lançar",exact:true}).click();
   const modal=page.getByRole("dialog",{name:"Nova Transação",exact:true});
   await modal.getByRole("button",{name:transfer?"Transferência":"Despesa",exact:true}).click();
   await modal.getByLabel("Valor do lançamento").fill("100.00");await modal.getByLabel("Descrição do lançamento").fill(description);
   await modal.getByLabel("Data do lançamento").fill("2027-01-15");await modal.getByLabel("Conta do lançamento").selectOption(a.id);
   if(transfer){await modal.getByLabel("Conta destino").selectOption(b.id);await modal.getByLabel("Taxa da transferência").fill("2.00");}
   else await modal.getByLabel("Categoria do lançamento").selectOption(categories[0].id);
   await modal.getByLabel("Registrar previsão (sem movimentar saldo)").setChecked(forecast);
   const response=page.waitForResponse(r=>r.url().endsWith("/api/transactions")&&r.request().method()==="POST");
   await modal.getByRole("button",{name:"Salvar Transação"}).click();const saved=await response;expect(saved.ok(),await saved.text()).toBe(true);
   await expect(modal).toHaveCount(0);await page.reload();return saved.json();
 }
 async function open(description:string,action:string,title:string){
   await page.getByText(description,{exact:true}).first().click();await page.getByRole("button",{name:action,exact:true}).click();
   return page.getByRole("dialog",{name:title,exact:true});
 }
 async function confirm(modal:ReturnType<Page["getByRole"]>,name:string,path:string){
   const response=page.waitForResponse(r=>r.url().includes(path)&&r.request().method()==="POST");
   await modal.getByRole("button",{name,exact:true}).click();const result=await response;expect(result.ok(),await result.text()).toBe(true);
   await expect(modal).toHaveCount(0);await page.reload();return result.json();
 }
 const forecast=await create("SAN previsão preservada",true);
 expect(await accountBalance(a.id)).toBe(1000);
 let modal=await open("SAN previsão preservada","Baixar previsão","Baixar previsão");
 await modal.getByLabel("Valor da baixa").fill("40.00");await modal.getByLabel("Data efetiva").fill("2027-01-16");
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await modal.screenshot({path:path.join(dir,`san-d2-baixa-${width}.png`),animations:"disabled"});}
 const settlement=await confirm(modal,"Confirmar baixa","/settlements");expect(await accountBalance(a.id)).toBe(960);
 for(const amount of ["10.00","30.00"]){
   modal=await open("Baixa - SAN previsão preservada","Estornar parcial ou total","Estornar lançamento");
   await modal.getByLabel("Valor do estorno").fill(amount);await modal.getByLabel("Data efetiva").fill("2027-01-17");await modal.getByLabel("Motivo").fill(`Devolução ${amount}`);
   await confirm(modal,"Confirmar estorno","/reversals");
 }
 expect(await accountBalance(a.id)).toBe(1000);
 let current=(await rows()).find((t:{id:string})=>t.id===forecast.id);expect(current.amount).toBe(100);expect(current.date).toBe("2027-01-15");expect(current.remainingAmount).toBe(100);
 expect((await rows()).find((t:{id:string})=>t.id===settlement.id).status).toBe("REVERSED");
 modal=await open("SAN previsão preservada","Baixar previsão","Baixar previsão");
 await modal.getByLabel("Data efetiva").fill("2027-01-18");await confirm(modal,"Confirmar baixa","/settlements");
 expect(await accountBalance(a.id)).toBe(900);
 const direct=await create("SAN despesa realizada",false);
 let lastCommand:Record<string,unknown>|null=null;
 for(const amount of ["30.00","70.00"]){
   modal=await open("SAN despesa realizada","Estornar parcial ou total","Estornar lançamento");
   await modal.getByLabel("Valor do estorno").fill(amount);await modal.getByLabel("Data efetiva").fill("2027-01-19");await modal.getByLabel("Motivo").fill(`Reembolso ${amount}`);
   for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await modal.screenshot({path:path.join(dir,`san-d2-estorno-${width}.png`),animations:"disabled"});}
   const response=page.waitForResponse(r=>r.url().endsWith(`/transactions/${direct.id}/reversals`)&&r.request().method()==="POST");
   await modal.getByRole("button",{name:"Confirmar estorno"}).click();const result=await response;expect(result.ok()).toBe(true);lastCommand=result.request().postDataJSON();
   await expect(modal).toHaveCount(0);await page.reload();
 }
 await post(page,`/transactions/${direct.id}/reversals`,lastCommand);expect(await accountBalance(a.id)).toBe(900);
 const transfer=await create("SAN transferência prevista",true,true);
 expect(await accountBalance(a.id)).toBe(900);expect(await accountBalance(b.id)).toBe(100);
 modal=await open("SAN transferência prevista","Realizar transferência prevista","Realizar transferência prevista");
 await modal.getByLabel("Data efetiva").fill("2027-01-20");await modal.getByLabel("Motivo").fill("Transferência confirmada no banco");
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await modal.screenshot({path:path.join(dir,`san-d2-transferencia-${width}.png`),animations:"disabled"});}
 const actual=await confirm(modal,"Confirmar realização","/realizations");
 expect(await accountBalance(a.id)).toBe(798);expect(await accountBalance(b.id)).toBe(200);
 const history=await rows();expect(history.filter((t:{operationId:string,status:string})=>t.operationId===transfer.operationId&&t.status==="FULFILLED")).toHaveLength(3);
 expect(history.filter((t:{operationId:string,status:string})=>t.operationId===actual.operationId&&t.status==="SETTLED")).toHaveLength(3);
 current=history.find((t:{id:string})=>t.id===forecast.id);expect(current.status).toBe("FULFILLED");
 await writeFile(path.join(dir,"san-d2-history.json"),JSON.stringify({forecast,settlement,direct,transfer,actual,history},null,2));
});

test("SAN-D1 duas intenções iguais, saldo pagável, recibo e conflito",async({page})=>{
 await start(page,"payment");
 const a=await post(page,"/accounts",{name:`${ns}-cash`,type:"CHECKING",initialBalance:1000,color:"#10b981"});
 const c=await post(page,"/cards",{name:`${ns}-card`,last4Digits:"4242",limit:1000,closingDay:20,dueDay:28,brand:"VISA",color:"#7c3aed"});
 const categories=await json(page,"/categories?type=EXPENSE");
 await post(page,"/cards/transaction",{cardId:c.id,categoryId:categories[0].id,description:"Compra300",amount:300,date:"2027-01-10",time:null,totalInstallments:1});
 await page.goto("/cartoes");
 const bodies:Array<Record<string,unknown>>=[];
 for(const suggested of ["300.00","200.00"]){
   await page.reload();await page.getByRole("button",{name:`Ver fatura de ${c.name}, final 4242`}).click();
   await page.getByRole("dialog",{name:`${c.name} •••• 4242`}).getByRole("button",{name:/^(Pagar|Adiantar)/}).click();
   const modal=page.getByRole("dialog",{name:`Pagar Fatura - ${c.name}`,exact:true});
   await expect(modal.getByLabel("Valor do Pagamento")).toHaveValue(suggested);
   await modal.getByRole("button",{name:"Adiantamento",exact:true}).click();
   await modal.getByLabel("Valor do Pagamento").fill("100");await modal.getByLabel("Pagar com").selectOption(a.id);
   const response=page.waitForResponse(r=>r.url().endsWith(`/cards/${c.id}/pay`)&&r.request().method()==="POST");
   await modal.getByRole("button",{name:"Confirmar Pagamento"}).click();const paid=await response;expect(paid.ok()).toBe(true);
   bodies.push(paid.request().postDataJSON());await expect(modal).toHaveCount(0);
 }
 expect(bodies[0].operationId).not.toBe(bodies[1].operationId);
 const replay=await post(page,`/cards/${c.id}/pay`,bodies[0]);
 expect(replay.operationId).toBe(bodies[0].operationId);
 const conflict=await page.request.post(`/api/cards/${c.id}/pay`,{data:{...bodies[0],amount:99}});expect(conflict.status()).toBe(409);
 expect((await json(page,"/accounts")).find((v:{id:string})=>v.id===a.id).balance).toBe(800);
 const invoice=await json(page,`/cards/${c.id}/invoice?month=1&year=2027`);expect(invoice.payableAmount).toBe(100);expect(invoice.totalAmount).toBe(300);
 await page.reload();await page.getByRole("button",{name:`Ver fatura de ${c.name}, final 4242`}).click();
 await page.getByRole("dialog",{name:`${c.name} •••• 4242`}).getByRole("button",{name:/^(Pagar|Adiantar)/}).click();
 const modal=page.getByRole("dialog",{name:`Pagar Fatura - ${c.name}`,exact:true});
 await expect(modal.getByLabel("Valor do Pagamento")).toHaveValue("100.00");
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await modal.screenshot({path:path.join(dir,`san-d1-payment-${width}.png`),animations:"disabled"});}
 await writeFile(path.join(dir,"san-d1-receipt.json"),JSON.stringify({bodies,replay,invoice},null,2));
});

test("SAN-B criar item, reload, consumir reserva, excluir intenção e reembolsar pela UI",async({page})=>{
 await start(page,"goal");
 const a=await post(page,"/accounts",{name:`${ns}-source`,type:"CHECKING",initialBalance:1000,color:"#10b981"});
 const g=await post(page,"/goals",{title:`${ns}-goal`,targetValue:1000,deadline:"2028-01-01",type:"MONETARY",useChecklist:true,color:"BLUE"});
 await post(page,`/goals/${g.id}/deposit`,{accountId:a.id,amount:300,note:"Reserva"});
 await page.goto("/metas");await page.getByText(g.title,{exact:true}).click();
 await page.getByRole("button",{name:/Adicionar.*item/i}).click();
 await page.getByPlaceholder("Nome do item (ex: Processador)").fill("Compra saneamento");
 await page.getByPlaceholder(/Valor|Estimado|Preço/i).fill("120");
 const added=page.waitForResponse(r=>r.url().endsWith(`/api/goals/${g.id}/items`)&&r.request().method()==="POST");
 await page.getByRole("button",{name:"Adicionar",exact:true}).click();expect((await added).ok()).toBe(true);
 await page.reload();await page.getByText(g.title,{exact:true}).click();
 await page.getByRole("button",{name:"Comprar Compra saneamento"}).click();
 const allocations=await json(page,`/goals/${g.id}/allocations`);
 await page.locator("select").filter({has:page.locator(`option[value="RES_${allocations[0].id}"]`)}).selectOption(`RES_${allocations[0].id}`);
 const bought=page.waitForResponse(r=>r.url().endsWith("/purchase")&&r.request().method()==="PATCH");
 await page.getByRole("button",{name:"Confirmar",exact:true}).click();expect((await bought).ok()).toBe(true);
 expect((await json(page,"/accounts")).find((x:{id:string})=>x.id===a.id).balance).toBe(880);
 expect((await json(page,`/goals/${g.id}/allocations`))[0].amount).toBe(180);
 await page.getByRole("button",{name:"Deletar Meta",exact:true}).click();
 const modal=page.getByRole("dialog",{name:"Excluir Meta",exact:true});
 const deleted=page.waitForResponse(r=>r.url().endsWith(`/api/goals/${g.id}`)&&r.request().method()==="DELETE");
 await modal.getByRole("button",{name:"Excluir",exact:true}).click();expect((await deleted).status()).toBe(204);
 await page.reload();
 const history=page.getByRole("region",{name:"Histórico de compras"});
 await expect(history.getByText("Compra saneamento",{exact:true})).toBeVisible();
 const refunded=page.waitForResponse(r=>r.url().endsWith("/refund")&&r.request().method()==="POST");
 await history.getByRole("button",{name:"Reembolsar compra"}).click();expect((await refunded).ok()).toBe(true);
 await page.reload();await expect(history.getByText("Reembolsada")).toBeVisible();
 expect((await json(page,"/accounts")).find((x:{id:string})=>x.id===a.id).balance).toBe(1000);
 await mkdir(dir,{recursive:true});await writeFile(path.join(dir,"san-b-purchases.json"),JSON.stringify(await json(page,"/goals/purchases"),null,2));
 for(const width of [360,768,1440]) {await page.setViewportSize({width,height:900});await history.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,`san-b-${width}.png`),animations:"disabled"});}
});

test("SAN-C avaliação auditada, resgate B08 e encerramento pela UI",async({page})=>{
 await start(page,"valuation");
 const a=await post(page,"/accounts",{name:`${ns}-cash`,type:"CHECKING",initialBalance:1000,color:"#10b981"});
 const i=await post(page,"/investments",{ticker:"SANFIX",name:"Renda fixa saneamento",type:"FIXED_INCOME",openingQuantity:1000,openingCost:1000,openingValue:1000,valuationDate:"2027-01-15",valuationSource:"USER_PROVIDED"});
 const open=async()=>{await page.getByText("SANFIX",{exact:true}).click();await page.getByRole("button",{name:"Atualizar Saldo",exact:true}).click();return page.getByRole("dialog",{name:"SANFIX - Operação"});};
 await page.goto("/investimentos");
 let modal=await open();
 await modal.getByLabel("Valor informado").fill("1100");
 await modal.getByLabel("Motivo da avaliação").fill("Extrato de renda fixa");
 await modal.getByLabel("Data da avaliação").fill("2027-01-15");
 let response=page.waitForResponse(r=>r.url().endsWith("/update-balance")&&r.request().method()==="POST");
 await modal.getByRole("button",{name:"Confirmar Operação"}).click();expect((await response).ok()).toBe(true);
 await page.reload();modal=await open();await modal.getByRole("button",{name:"Resgatar",exact:true}).click();
 await modal.getByLabel("Valor informado").fill("220");await modal.getByLabel("Conta",{exact:true}).selectOption(a.id);
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await modal.screenshot({path:path.join(dir,`san-c-resgate-modal-${width}.png`),animations:"disabled"});await page.screenshot({path:path.join(dir,`san-c-resgate-${width}.png`),animations:"disabled"});}
 response=page.waitForResponse(r=>r.url().endsWith("/investments/operation")&&r.request().method()==="POST");
 await modal.getByRole("button",{name:"Confirmar Operação"}).click();expect((await response).ok()).toBe(true);
 await page.reload();
 let asset=(await json(page,"/investments")).find((v:{id:string})=>v.id===i.id);
 expect([asset.quantity,asset.totalCost,asset.valuationAmount]).toEqual([800,800,880]);
 modal=await open();await modal.getByRole("button",{name:"Resgatar",exact:true}).click();
 await modal.getByLabel("Valor informado").fill("880");await modal.getByLabel("Taxas / retenções").fill("1");await modal.getByLabel("Conta",{exact:true}).selectOption(a.id);
 response=page.waitForResponse(r=>r.url().endsWith("/investments/operation")&&r.request().method()==="POST");
 await modal.getByRole("button",{name:"Confirmar Operação"}).click();expect((await response).ok()).toBe(true);
 await page.reload();asset=(await json(page,"/investments")).find((v:{id:string})=>v.id===i.id);
 expect([asset.quantity,asset.totalCost,asset.valuationAmount]).toEqual([0,0,0]);
 expect((await json(page,"/accounts")).find((v:{id:string})=>v.id===a.id).balance).toBe(2099);
 await writeFile(path.join(dir,"san-c-history.json"),JSON.stringify(await json(page,`/investments/${i.id}/history`),null,2));
});

test("SAN-C2 compensar aquisição pela UI, reload e auditoria preservada",async({page})=>{
 await start(page,"correction");
 const a=await post(page,"/accounts",{name:`${ns}-source`,type:"CHECKING",initialBalance:1000,color:"#10b981"});
 const i=await post(page,"/investments",{ticker:"SANCORR",name:"Compensação saneamento",type:"STOCK",openingQuantity:0,openingCost:0});
 await post(page,"/investments/operation",{investmentId:i.id,type:"BUY",quantity:20,price:10,fees:2,date:"2027-01-15",accountId:a.id});
 const original=(await json(page,`/investments/${i.id}/history`))[0];
 const invalid=await page.request.post(`/api/investments/operation/${original.id}/corrections`,{data:{operationId:crypto.randomUUID(),date:"2027-01-15",reason:"Fronteira decimal",returnedFees:2}});
 expect(invalid.status()).toBe(400);
 await page.goto("/investimentos");await page.getByText("SANCORR",{exact:true}).click();
 await page.getByRole("button",{name:"Compensar operação",exact:true}).click();
 const modal=page.getByRole("dialog",{name:"Compensar operação",exact:true});
 await modal.getByLabel("Motivo",{exact:true}).fill("Cancelamento E18 comprovado");
 await modal.getByLabel("Taxas devolvidas",{exact:true}).fill("2");
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await modal.screenshot({path:path.join(dir,`san-c2-modal-${width}.png`),animations:"disabled"});}
 const response=page.waitForResponse(r=>r.url().endsWith("/corrections")&&r.request().method()==="POST");
 await modal.getByRole("button",{name:"Confirmar compensação",exact:true}).click();expect((await response).ok()).toBe(true);
 await page.reload();await page.getByText("SANCORR",{exact:true}).click();
 await expect(page.getByRole("region",{name:"Compensações registradas"}).getByText(/Cancelamento E18 comprovado/)).toBeVisible();
 expect((await json(page,"/accounts")).find((v:{id:string})=>v.id===a.id).balance).toBe(1000);
 const asset=(await json(page,"/investments")).find((v:{id:string})=>v.id===i.id);
 expect([asset.quantity,asset.totalCost,asset.valuationAmount]).toEqual([0,0,0]);
 const history=await json(page,`/investments/${i.id}/history`);expect(history).toHaveLength(1);expect(history[0].costDelta).toBe(202);
 const corrections=await json(page,`/investments/${i.id}/corrections`);expect(corrections).toHaveLength(1);
 await writeFile(path.join(dir,"san-c2-audit.json"),JSON.stringify({history,corrections},null,2));
});

test("SAN-E3 cobertura parcial e zero conhecido são distintos após filtro, reload e download",async({page})=>{
 await start(page,"coverage");
 const a=await post(page,"/accounts",{name:"SAN fonte com base dezembro",type:"CHECKING",initialBalance:0,color:"BLUE",openingDate:"2026-12-01"});
 const flow=page.locator("p").filter({hasText:/^Fluxo líquido registrado/});
 const amount=flow.locator("xpath=following-sibling::span[1]");
 const partial=async()=>{
   await expect(flow).toHaveText(/^Fluxo líquido registrado\s*Parcial$/);
   await expect(flow.getByText("Parcial",{exact:true})).toBeVisible();
 };
 await page.goto("/extrato");await partial();
 await page.getByRole("button",{name:"Todas as Contas",exact:true}).click();await page.getByRole("menuitem",{name:a.name,exact:true}).click();
 await page.getByRole("button",{name:"Mês anterior do extrato",exact:true}).click();
 // The COMPLETE state has no warning badge and shows an exact zero.
 await expect(flow).toHaveText("Fluxo líquido registrado");
 await expect(amount).toHaveText("R$ 0,00");
 const covered=await json(page,"/transactions/summary?month=12&year=2026&accountId="+a.id);expect([covered.entries,covered.exits,covered.balance]).toEqual([0,0,0]);expect(covered.coverage.state).toBe("COMPLETE");
 const download=page.waitForEvent("download");await page.getByRole("button",{name:"Exportar período",exact:true}).click();await (await download).saveAs(path.join(dir,"san-e3-zero-conhecido.xlsx"));
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await flow.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,"san-e3-zero-"+width+".png"),animations:"disabled"});}
 await page.getByRole("button",{name:"Mês anterior do extrato",exact:true}).click();
 await expect(flow.getByText("Sem cobertura",{exact:true})).toBeVisible();
 const absent=await json(page,"/transactions/summary?month=11&year=2026&accountId="+a.id);expect([absent.entries,absent.exits,absent.balance]).toEqual([null,null,null]);expect(absent.coverage.state).toBe("UNAVAILABLE");
 const absentDownload=page.waitForEvent("download");await page.getByRole("button",{name:"Exportar período",exact:true}).click();await (await absentDownload).saveAs(path.join(dir,"san-e3-ausente.xlsx"));
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await flow.getByText("Sem cobertura",{exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,"san-e3-ausente-"+width+".png"),animations:"disabled"});}
 await page.reload();await partial();
 await page.goto("/resumo-anual");await page.getByRole("button",{name:"Ano anterior",exact:true}).click();await expect(page.getByText("Sem períodos completos comparáveis; crescimento indisponível.")).toBeVisible();
 const year=await json(page,"/annual-summary?year=2026");expect(year.balance.totalIncome).toBeNull();expect(year.balance.coverage.state).toBe("UNAVAILABLE");expect(year.comparison.incomeGrowthPercentage).toBeNull();
 // Framer Motion animates the parent grid; visible text alone can still be transparent in a capture.
 await expect(page.locator("main > div.grid")).toHaveCSS("opacity","1");
 for(const width of [360,768,1440]){await page.setViewportSize({width,height:900});await page.getByRole("heading",{name:/^Resultado registrado no ano\s*Sem cobertura$/}).scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,"san-e3-anual-"+width+".png"),fullPage:true,animations:"disabled"});}
 await writeFile(path.join(dir,"san-e3-coverage.json"),JSON.stringify({covered,absent,year},null,2));
});
