import {TransactionCommandModal} from "@/components/forms/transactionCommandModal";
import {fireEvent,render,screen} from '@testing-library/react';
import {isInaccessible} from '@testing-library/dom';
import {expect,test,vi} from 'vitest';
import {TransactionDetails} from '@/components/screens/extract/transactionDetails';
import {TransactionItem} from '@/components/screens/extract/transactionItem';
import type {Transaction} from '@/types';
const user=vi.hoisted(()=>({privacyMode:false}));
vi.mock('@/hooks/useUser',()=>({useUser:()=>({user})}));
const tx:Transaction={id:'privacy-detail',accountId:'synthetic-account',createdAt:'2027-01-15T12:00:00Z',description:'Lançamento protegido',amount:1300,cashAmount:1200,cashDelta:1200,remainingAmount:100,type:'INCOME',date:'2027-01-15',isPaid:true};
test('RF15-02: lista/detalhe não anunciam valor, caixa, bruto ou restante no modo privado',()=>{
 const view=()=> <><TransactionItem item={tx} accountsById={new Map()} onClick={()=>{}} isLast/><TransactionDetails transaction={tx} accounts={[]} categories={[]} isOpen onClose={()=>{}} onUpdate={async()=>{}} onDelete={()=>{}}/></>;
 const r=render(view());
 const amounts = () => screen.getAllByText(/R\$.*(?:1\.300,00|1\.200,00|100,00)/);
 const visible = amounts().map(node => node.textContent);
 expect(visible).toHaveLength(4);
 expect(screen.getAllByText(/R\$\s*1\.300,00/)).toHaveLength(2);
 expect(screen.getAllByText(/R\$\s*1\.200,00/)).toHaveLength(2);
 expect(visible.join(' ')).toMatch(/1\.300,00/);
 expect(visible.join(' ')).toMatch(/1\.200,00/);
 expect(screen.queryByText(/R\$\s*100,00/)).toBeNull();
 for(const node of amounts())expect(isInaccessible(node)).toBe(false);
 user.privacyMode=true;r.rerender(view());
 for(const node of amounts())expect(isInaccessible(node)).toBe(true);
 expect(screen.getAllByText('Valor oculto')).toHaveLength(visible.length);
 user.privacyMode=false;r.rerender(view());
 expect(amounts().map(node => node.textContent)).toEqual(visible);
 for(const node of amounts())expect(isInaccessible(node)).toBe(false);
});

test('CF039: privacidade suspende edição aberta sem revelar nem perder o valor', () => {
 const update = vi.fn();
 const view = () => <TransactionDetails transaction={tx} accounts={[]} categories={[]} isOpen
   onClose={vi.fn()} onUpdate={update} onDelete={vi.fn()} />;
 user.privacyMode=false;
 const r=render(view());
 fireEvent.click(screen.getByRole('button',{name:'Editar'}));
 const field=screen.getByRole('spinbutton');
 fireEvent.change(field,{target:{value:'432.10'}});
 user.privacyMode=true;
 try {
   r.rerender(view());
   expect(screen.queryByRole('spinbutton')).toBeNull();
   const save=screen.getByRole('button',{name:'Salvar'}) as HTMLButtonElement;
   expect(save.disabled).toBe(true);
   fireEvent.submit(save.form!);
   expect(update).not.toHaveBeenCalled();
 } finally {
   user.privacyMode=false;
 }
 r.rerender(view());
 expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('432.10');
});

test('CF039: detalhe protegido bloqueia entrada na edição', () => {
 user.privacyMode=true;
 try {
   render(<TransactionDetails transaction={tx} accounts={[]} categories={[]} isOpen
     onClose={vi.fn()} onUpdate={vi.fn()} onDelete={vi.fn()} />);
   const edit=screen.getByRole('button',{name:'Editar'}) as HTMLButtonElement;
   expect(edit.disabled).toBe(true);
   fireEvent.click(edit);
   expect(screen.queryByRole('spinbutton')).toBeNull();
 } finally {
   user.privacyMode=false;
 }
});

test.each(['settle','reverse','realizeTransfer'] as const)('CF039: privacidade protege %s no detalhe e no comando aberto', kind => {
 const transaction: Transaction = {...tx, status:kind==='reverse'?'SETTLED':'PENDING',
   type:kind==='realizeTransfer'?'TRANSFER':'INCOME'};
 const onCommand=vi.fn();
 user.privacyMode=true;
 try {
   const details=render(<TransactionDetails transaction={transaction} accounts={[]} categories={[]} isOpen
     onClose={vi.fn()} onUpdate={vi.fn()} onDelete={vi.fn()} onCommand={onCommand} />);
   const action=screen.getByRole('button',{name:/Baixar previsão|Estornar parcial|Realizar transferência prevista/});
   fireEvent.click(action);
   expect(onCommand).not.toHaveBeenCalled();
   details.unmount();
   const view=()=> <TransactionCommandModal transaction={transaction} kind={kind} ownerId="owner" onClose={vi.fn()} onSuccess={vi.fn()}/>;
   user.privacyMode=false;
   const r=render(view());
   expect(screen.getByText(/Restante .*100,00/)).toBeDefined();
   if(kind!=='realizeTransfer') fireEvent.change(screen.getByRole('spinbutton'),{target:{value:'43'}});
   user.privacyMode=true;
   r.rerender(view());
   expect(document.body.textContent).not.toContain('100,00');
   expect(screen.queryByRole('spinbutton')).toBeNull();
   expect(screen.queryByRole('button',{name:/Confirmar/})).toBeNull();
   user.privacyMode=false;
   r.rerender(view());
   if(kind!=='realizeTransfer') expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('43');
 } finally { user.privacyMode=false; }
});
