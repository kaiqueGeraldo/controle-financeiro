import { readFileSync } from "node:fs";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { validarEmail } from "@/validators/inputValidator";
import { OnboardingInvitation } from "@/components/onboarding/OnboardingInvitation";
import { inviteToOnboarding, dismissOnboardingInvite, getOnboardingInvite } from "@/services/onboarding/invitation";
import { AnswersReview } from "@/screens/private/onboarding/Review";
import { InvoiceDetails } from "@/components/screens/cards/invoiceDetails";

const auth = vi.hoisted(() => ({ user: { id: "A", email: "a@example.test", privacyMode: false }, push: vi.fn() }));
vi.mock("@/hooks/useUser", () => ({ useUser: () => ({ user: auth.user }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: auth.push }) }));
beforeEach(() => { dismissOnboardingInvite(); auth.push.mockReset(); });

it.each(["name@oioi", "name@", "a b@example.com", "name@-host.com", "name@host-.com", "name@example..com", "name@@example.com"])("rejects a malformed new address: %s", email => {
  expect(validarEmail(email)).not.toBe("");
});
it.each(["name+tag@example.com", "name@sub.example.com.br", "pessoal@example.test", "name@xn--exemplo-9za.com"])("accepts a full domain: %s", email => {
  expect(validarEmail(email)).toBe("");
});
it("preserves login for previously registered single-label domains", () => { expect(validarEmail("name@oioi", false)).toBe(""); });
it("invites only the newly registered owner and lets them defer without navigation", async () => {
  inviteToOnboarding("other@example.test");
  const { unmount } = render(<OnboardingInvitation />);
  expect(screen.queryByRole("dialog")).toBeNull(); unmount();
  inviteToOnboarding(auth.user.email); render(<OnboardingInvitation />);
  await userEvent.click(screen.getByRole("button", { name: "Fazer mais tarde" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(getOnboardingInvite()).toBeNull(); expect(auth.push).not.toHaveBeenCalled();
});
it("opens onboarding only after choosing to start", async () => {
  inviteToOnboarding(auth.user.email); render(<OnboardingInvitation />);
  await userEvent.click(screen.getByRole("button", { name: "Começar configuração" }));
  expect(auth.push).toHaveBeenCalledWith("/onboarding"); expect(getOnboardingInvite()).toBeNull();
});
it("reviews known amounts without leaking the transport enum and preserves unknowns", () => {
  const e01 = JSON.parse(readFileSync("tests/fixtures/onboarding/examples.json", "utf8"));
  render(<AnswersReview draft={e01.draft.payload} choices={[]} />);
  expect(screen.queryByText(/KNOWN/)).toBeNull();
  expect(screen.getAllByText(/Saldo:.*1\.000,00/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/desconhecido \/ indisponível/).length).toBeGreaterThan(0);
});
it("shows a payment separately from the purchase, including prepayment", () => {
  render(<InvoiceDetails card={{id:"card",name:"Cartão teste",last4Digits:"1234",limit:1000,closingDay:20,dueDay:28,color:"#000",brand:"VISA",currentInvoiceValue:0}} isOpen onClose={vi.fn()}
    invoiceData={{id:"invoice",month:11,year:2026,status:"PAID",totalAmount:60,payableAmount:0,transactions:[{id:"purchase",description:"Compra teste",amount:60,date:"2026-11-10"}],payments:[{id:"payment",accountId:"A",amount:60,date:"2026-11-13",prepayment:true}]}}
    isLoadingInvoice={false} viewDateFormatted="novembro de 2026" onChangeMonth={vi.fn()} onPay={vi.fn()} onDelete={vi.fn()} onUpdateLimit={vi.fn()} />);
  expect(screen.getByRole("region", {name:"Pagamentos desta fatura"})).toBeTruthy();
  expect(screen.getByText(/Adiantamento ·/)).toBeTruthy();
  expect(screen.getAllByText("Compra teste")).toHaveLength(1);
});
