package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.card.*;
import com.controlefinanceiro.api.domain.card.dto.CreateCardTransactionDTO;
import com.controlefinanceiro.api.domain.card.dto.PayInvoiceDTO;
import com.controlefinanceiro.api.domain.card.dto.CardOpeningPosition;
import com.controlefinanceiro.api.domain.card.dto.UpdateCardTransactionDTO;
import com.controlefinanceiro.api.domain.account.*;
import com.controlefinanceiro.api.domain.category.Category;
import com.controlefinanceiro.api.domain.category.CategoryRepository;
import com.controlefinanceiro.api.domain.category.DefaultCategory;
import com.controlefinanceiro.api.domain.transaction.TransactionType;
import com.controlefinanceiro.api.domain.transaction.TransactionRepository;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.support.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.concurrent.*;

import static org.mockito.Mockito.*;
import static org.mockito.AdditionalAnswers.delegatesTo;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class Cf019CardIntegrationTest extends PostgresIntegrationTest {
    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(booleans = {false, true})
    void separateRollChainsStopAtOpenOrMissingFebruary(boolean missingFebruary) {
        Fixture f = fixture(20, 28);
        UUID card = f.card().getId();
        Account source = account(f.owner());
        for (int month : List.of(1, 3)) {
            service.createTransaction(purchase(f, "100.00", LocalDate.of(2026, month, 10), 1), f.owner());
            service.payInvoice(card, new PayInvoiceDTO(source.getId(), new BigDecimal("30.00"),
                    LocalDate.of(2026, month, 28), "10:00", month, 2026, "CF019 parcial", false), f.owner());
            if (month == 1 && missingFebruary) {
                assertThat(sql.update("delete from invoices where card_id=? and year=2026 and month=2", card)).isOne();
            }
        }
        assertThat(service.getInvoiceDetails(card, 4, 2026, f.owner()).carriedAmount()).isEqualByComparingTo("70");
        assertThat(plannedAmount(f, 4)).isEqualByComparingTo("70");
        Object original = ReflectionTestUtils.getField(service, "clock");
        try {
            ReflectionTestUtils.setField(service, "clock", Clock.fixed(
                    Instant.parse("2026-04-10T12:00:00Z"), ZoneId.of("America/Sao_Paulo")));
            var summary = service.listAllWithSummary(f.owner()).getFirst();
            assertThat(summary.currentInvoiceValue()).isEqualByComparingTo("70");
            assertThat(summary.committedLimit()).isEqualByComparingTo("140");
        } finally {
            ReflectionTestUtils.setField(service, "clock", original);
        }
        service.payInvoice(card, new PayInvoiceDTO(source.getId(), new BigDecimal("70.00"),
                LocalDate.of(2026, 4, 28), "10:00", 4, 2026, "CF019 abril", false), f.owner());
        assertThat(service.getInvoiceDetails(card, 4, 2026, f.owner()).status()).isEqualTo("PAID");
        assertThat(service.getInvoiceDetails(card, 1, 2026, f.owner()).payableAmount()).isEqualByComparingTo("70");
        if (!missingFebruary) assertThat(plannedAmount(f, 2)).isEqualByComparingTo("70");

        service.payInvoice(card, new PayInvoiceDTO(source.getId(), new BigDecimal("20.00"),
                LocalDate.of(2026, 4, 29), "10:00", 1, 2026, "CF019 complemento", false), f.owner());
        assertThat(invoices.findByCardIdAndMonthAndYear(card, 2, 2026)).isPresent();
        assertThat(plannedAmount(f, 2)).isEqualByComparingTo("50");
        assertThat(service.getInvoiceDetails(card, 2, 2026, f.owner()).carriedAmount()).isEqualByComparingTo("50");
        assertThat(service.getInvoiceDetails(card, 4, 2026, f.owner()).payableAmount()).isZero();
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(booleans = {false, true})
    void emptyRolledBridgeSettlesOnlyWhenEarlierDebtIsGone(boolean refund) {
        Fixture f = fixture(20, 28);
        Account source = account(f.owner());
        UUID card = f.card().getId();
        UUID august = service.createTransaction(purchase(f, "100.00", LocalDate.of(2026, 8, 19), 1), f.owner());
        service.payInvoice(card, augustPayment(source), f.owner());
        service.payInvoice(card, payment(source, "20.00", false), f.owner());
        assertThat(service.getInvoiceDetails(card, 9, 2026, f.owner()).status()).isEqualTo("ROLLED");
        assertThat(plannedAmount(f, 10)).isEqualByComparingTo("50");
        for (String amount : List.of("49.99", "0.01")) {
            LocalDate date = LocalDate.of(2026, 10, 10);
            if (refund) {
                service.refundPurchase(august, new BigDecimal(amount), date, UUID.randomUUID(), f.owner());
            } else {
                service.payInvoice(card, new PayInvoiceDTO(source.getId(), new BigDecimal(amount),
                        date, "10:00", 10, 2026, "CF019 outubro", true), f.owner());
            }
            if (amount.equals("49.99")) {
                assertThat(service.getInvoiceDetails(card, 9, 2026, f.owner()).status()).isEqualTo("ROLLED");
                assertThat(septemberPlanStatus(f)).isEqualTo("SAVED");
                assertThat(plannedAmount(f, 10)).isEqualByComparingTo("0.01");
            }
        }
        assertThat(service.getInvoiceDetails(card, 8, 2026, f.owner()).status()).isEqualTo("PAID");
        assertThat(service.getInvoiceDetails(card, 9, 2026, f.owner()).status()).isEqualTo("PAID");
        assertThat(septemberPlanStatus(f)).isEqualTo("PAID");
        assertThat(plannedAmount(f, 10)).isZero();
        assertThat(outstanding(card)).isZero();
    }

    @Test
    void prepaymentOnRolledInvoiceSettlesSourceAndRemovesCarry() {
        Fixture f = fixture(20, 28);
        Account source = account(f.owner());
        UUID card = f.card().getId();
        service.createTransaction(purchase(f, "100.00", LocalDate.of(2026, 9, 19), 1), f.owner());
        service.payInvoice(card, payment(source, "30.00", false), f.owner());
        service.payInvoice(card, payment(source, "70.00", true), f.owner());
        assertThat(service.getInvoiceDetails(card, 9, 2026, f.owner()).status()).isEqualTo("PAID");
        assertThat(septemberPlanStatus(f)).isEqualTo("PAID");
        assertThat(plannedAmount(f, 10)).isZero();
    }

    @Test
    void invoiceShowsPersistedPaymentsSeparatelyWithoutDuplicatingPurchasesOrLeakingOwnership() {
        Fixture fixture = fixture(20, 28);
        Account account = account(fixture.owner());
        service.createTransaction(purchase(fixture, "100.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        service.payInvoice(fixture.card().getId(), payment(account, "30.00", true), fixture.owner());
        service.payInvoice(fixture.card().getId(), payment(account, "70.00", false), fixture.owner());
        var details = service.getInvoiceDetails(fixture.card().getId(), 9, 2026, fixture.owner());
        assertThat(details.transactions()).hasSize(1);
        assertThat(details.payments()).hasSize(2);
        assertThat(details.payments().stream().map(p -> p.amount()).reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("100.00");
        assertThat(details.payments()).allMatch(p -> p.accountId().equals(account.getId()));
        assertThat(details.payments()).anyMatch(p -> p.prepayment());
        assertThat(details.payableAmount()).isEqualByComparingTo("0.00");
        assertThat(accounts.findById(account.getId()).orElseThrow().getBalance()).isEqualByComparingTo("900.00");
        assertThatThrownBy(() -> service.getInvoiceDetails(fixture.card().getId(), 9, 2026, fixture(20, 28).owner())).hasMessageContaining("Cartão não encontrado");
        assertThat(service.getInvoiceDetails(fixture.card().getId(), 10, 2026, fixture.owner()).payments()).isEmpty();
    }
    @Autowired CreditCardService service;
    @Autowired UserRepository users;
    @Autowired CreditCardRepository cards;
    @Autowired CategoryRepository categories;
    @Autowired JdbcTemplate sql;
    @Autowired AccountRepository accounts;
    @Autowired InvoiceRepository invoices;
    @Autowired TransactionRepository bankTransactions;
    @Autowired CardTransactionRepository cardTransactions;
    @Autowired TransactionTemplate transactionTemplate;
    @Autowired FinancialInventoryGuard inventoryGuard;

    @Test
    void excessiveInstallmentsAreRejectedWithoutWritingInvoices() {
        Fixture fixture = fixture(20, 28);
        assertThatThrownBy(() -> service.createTransaction(
                purchase(fixture, "121.00", LocalDate.of(2026, 11, 10), 121), fixture.owner()))
                .isInstanceOf(com.controlefinanceiro.api.service.exception.BusinessRuleException.class)
                .hasMessageContaining("120 parcelas");
        assertThat(installments(fixture.card().getId())).isEmpty();
        assertThat(sql.queryForObject("select count(*) from invoices where card_id=?", Long.class,
                fixture.card().getId())).isZero();
    }

    @Test
    void installmentsReuseExistingInvoicesAcrossYearsWithOneRangeLookup() {
        Fixture fixture = fixture(20, 28);
        UUID cardId = fixture.card().getId();
        LocalDate date = LocalDate.of(2026, 11, 10);
        service.createTransaction(purchase(fixture, "12.00", date, 3), fixture.owner());
        InvoiceRepository observed = mock(InvoiceRepository.class, delegatesTo(invoices));
        ReflectionTestUtils.setField(service, "invoiceRepository", observed);
        try {
            service.createTransaction(purchase(fixture, "120.01", date, 12), fixture.owner());
            verify(observed).findForPurchase(cardId, 2026, 11, 2027, 10);
            verify(observed, never()).findByCardIdAndMonthAndYear(any(), any(), any());
            verify(observed, times(9)).save(any(Invoice.class));
        } finally {
            ReflectionTestUtils.setField(service, "invoiceRepository", invoices);
        }
        assertThat(installments(cardId)).hasSize(15);
        assertThat(installments(cardId).stream().map(Installment::amount).reduce(BigDecimal.ZERO, BigDecimal::add))
                .isEqualByComparingTo("132.01");
    }

    @Test
    void finalInstallmentGetsTheRemainderAndEachInstallmentHasOneSuccessiveCompetence() {
        Fixture fixture = fixture(20, 28);
        service.createTransaction(purchase(fixture, "100.00", LocalDate.of(2026, 9, 19), 3), fixture.owner());

        List<Installment> rows = installments(fixture.card().getId());
        assertThat(rows).containsExactly(
                new Installment(1, new BigDecimal("33.33"), 9, 2026),
                new Installment(2, new BigDecimal("33.33"), 10, 2026),
                new Installment(3, new BigDecimal("33.34"), 11, 2026));
        assertThat(rows.stream().map(Installment::amount).reduce(BigDecimal.ZERO, BigDecimal::add))
                .isEqualByComparingTo("100.00");
    }

    @Test
    void purchaseOnEffectiveClosingDayMovesToNextCycleAcrossLeapFebruary() {
        Fixture fixture = fixture(31, 10);
        service.createTransaction(purchase(fixture, "1.00", LocalDate.of(2024, 2, 28), 1), fixture.owner());
        service.createTransaction(purchase(fixture, "2.00", LocalDate.of(2024, 2, 29), 1), fixture.owner());
        service.createTransaction(purchase(fixture, "3.00", LocalDate.of(2024, 3, 1), 1), fixture.owner());

        assertThat(sql.queryForList("""
                select ct.amount, i.month, i.year, i.closing_date, i.due_date
                from card_transactions ct join invoices i on i.id=ct.invoice_id
                where i.card_id=? order by ct.amount
                """, fixture.card().getId()).stream().map(row -> new CycleRow(
                (BigDecimal) row.get("amount"), (Integer) row.get("month"),
                (Integer) row.get("year"), ((java.sql.Date) row.get("closing_date")).toLocalDate(),
                ((java.sql.Date) row.get("due_date")).toLocalDate())))
                .containsExactly(
                        new CycleRow(new BigDecimal("1.00"), 2, 2024,
                                LocalDate.of(2024, 2, 29), LocalDate.of(2024, 3, 10)),
                        new CycleRow(new BigDecimal("2.00"), 3, 2024,
                                LocalDate.of(2024, 3, 31), LocalDate.of(2024, 4, 10)),
                        new CycleRow(new BigDecimal("3.00"), 3, 2024,
                                LocalDate.of(2024, 3, 31), LocalDate.of(2024, 4, 10)));
    }

    @Test
    void nominalDay31ClampsInShortMonthWithoutDriftingTheFollowingInstallment() {
        Fixture fixture = fixture(20, 31);
        service.createTransaction(purchase(fixture, "0.03", LocalDate.of(2027, 1, 19), 3), fixture.owner());

        assertThat(sql.queryForList("""
                select ct.amount, i.month, i.year, i.closing_date, i.due_date
                from card_transactions ct join invoices i on i.id=ct.invoice_id
                where i.card_id=? order by ct.installment
                """, fixture.card().getId()).stream().map(row -> new CycleRow(
                (BigDecimal) row.get("amount"), (Integer) row.get("month"),
                (Integer) row.get("year"), ((java.sql.Date) row.get("closing_date")).toLocalDate(),
                ((java.sql.Date) row.get("due_date")).toLocalDate())))
                .containsExactly(
                        new CycleRow(new BigDecimal("0.01"), 1, 2027,
                                LocalDate.of(2027, 1, 20), LocalDate.of(2027, 1, 31)),
                        new CycleRow(new BigDecimal("0.01"), 2, 2027,
                                LocalDate.of(2027, 2, 20), LocalDate.of(2027, 2, 28)),
                        new CycleRow(new BigDecimal("0.01"), 3, 2027,
                                LocalDate.of(2027, 3, 20), LocalDate.of(2027, 3, 31)));
        assertThatThrownBy(() -> service.createTransaction(
                purchase(fixture, "0.01", LocalDate.of(2027, 1, 19), 2), fixture.owner()))
                .hasMessageContaining("cobrir todas as parcelas");
        assertThatThrownBy(() -> service.createTransaction(
                purchase(fixture, "1.005", LocalDate.of(2027, 1, 19), 1), fixture.owner()))
                .hasMessageContaining("centavos");
        assertThatThrownBy(() -> service.createTransaction(
                purchase(fixture, "1000000000000.00", LocalDate.of(2027, 1, 19), 1), fixture.owner()))
                .hasMessageContaining("centavos");
    }

    @Test
    void legacyPaidInvoiceDoesNotBecomeOutstandingDebtAndUnknownClosingIsNotInvented() {
        Fixture fixture = fixture(20, 28);
        service.createTransaction(purchase(fixture, "70.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        Invoice invoice = invoices.findByCardIdAndMonthAndYear(fixture.card().getId(), 9, 2026).orElseThrow();
        sql.update("update card_transactions set origin='LEGACY_UNKNOWN' where invoice_id=?", invoice.getId());
        sql.update("update invoices set status='PAID', closing_date=null, due_date=null where id=?", invoice.getId());

        assertThat(service.listAllWithSummary(fixture.owner()).getFirst().committedLimit())
                .isEqualByComparingTo("0.00");
        assertThat(service.getInvoiceDetails(fixture.card().getId(), 9, 2026, fixture.owner()).payableAmount())
                .isEqualByComparingTo("0.00");
        assertThat(service.getInvoiceDetails(fixture.card().getId(), 9, 2026, fixture.owner())
                .transactions().getFirst().remainingAmount()).isNull();
        assertThat(sql.queryForObject("select paid_amount from card_transactions where invoice_id=?",
                BigDecimal.class, invoice.getId())).isEqualByComparingTo("0.00");
    }

    @Test
    void purchaseAndCategoryMutationRejectOtherOwnerWithoutChangingDebt() {
        Fixture owner = fixture(20, 28);
        Fixture other = fixture(20, 28);
        UUID purchase = service.createTransaction(
                purchase(owner, "25.00", LocalDate.of(2026, 9, 19), 1), owner.owner());

        assertThatThrownBy(() -> service.createTransaction(
                new CreateCardTransactionDTO("Outra categoria", new BigDecimal("10.00"),
                        LocalDate.of(2026, 9, 19), "12:00", other.category().getId(),
                        owner.card().getId(), 1), owner.owner()))
                .hasMessageContaining("Categoria não encontrada");
        assertThatThrownBy(() -> service.updateTransaction(purchase,
                new UpdateCardTransactionDTO(null, other.category().getId()), owner.owner()))
                .hasMessageContaining("Categoria não encontrada");
        Account foreignAccount = account(other.owner());
        assertThatThrownBy(() -> service.payInvoice(owner.card().getId(),
                payment(foreignAccount, "10.00", false), owner.owner()))
                .hasMessageContaining("Conta de origem não encontrada");
        assertThatThrownBy(() -> service.payInvoice(owner.card().getId(),
                payment(foreignAccount, "10.00", false), other.owner()))
                .hasMessageContaining("Cartão não encontrado");
        assertThat(outstanding(owner.card().getId())).isEqualByComparingTo("25.00");
        assertThat(sql.queryForObject("select category_id from card_transactions where id=?",
                UUID.class, purchase)).isEqualTo(owner.category().getId());
    }

    @Test
    void partialThenFullPaymentSettlesTheSameDebtOnceWithoutCreatingExpense() {
        Fixture fixture = fixture(20, 28);
        Account account = account(fixture.owner());
        service.createTransaction(purchase(fixture, "200.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        Invoice invoice = invoices.findByCardIdAndMonthAndYear(fixture.card().getId(), 9, 2026).orElseThrow();

        PayInvoiceDTO partial = payment(account, "80.00", false);
        service.payInvoice(fixture.card().getId(), partial, fixture.owner());
        assertThat(sql.queryForObject("select status from invoices where id=?", String.class, invoice.getId()))
                .isEqualTo("ROLLED");
        assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("120.00");
        assertThat(sql.queryForObject("select count(*) from card_transactions ct join invoices i on i.id=ct.invoice_id where i.card_id=?",
                Integer.class, fixture.card().getId())).isOne();
        assertThat(plannedAmount(fixture, 10)).isEqualByComparingTo("120.00");
        assertThatThrownBy(() -> service.payInvoice(fixture.card().getId(), partial, fixture.owner()))
                .hasMessageContaining("registrado");

        service.payInvoice(fixture.card().getId(), payment(account, "120.00", false), fixture.owner());
        assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("0.00");
        assertThat(plannedAmount(fixture, 10)).isEqualByComparingTo("0.00");
        assertThat(accounts.findById(account.getId()).orElseThrow().getBalance()).isEqualByComparingTo("800.00");
        assertThat(bankTransactions.sumByTypeAndYear(fixture.owner().getId(), TransactionType.EXPENSE, 2026))
                .isEqualByComparingTo("0.00");
    }

    @Test
    void prepaymentAndFinalPaymentDoNotCreateNegativeCardPurchases() {
        Fixture fixture = fixture(20, 28);
        Account account = account(fixture.owner());
        service.createTransaction(purchase(fixture, "200.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        service.payInvoice(fixture.card().getId(), payment(account, "50.00", true), fixture.owner());
        assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("150.00");
        assertThat(sql.queryForObject("select count(*) from card_transactions ct join invoices i on i.id=ct.invoice_id where i.card_id=? and ct.amount<0",
                Integer.class, fixture.card().getId())).isZero();
        service.payInvoice(fixture.card().getId(), payment(account, "150.00", false), fixture.owner());
        assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("0.00");
    }

    @Test
    void refundReducesUnpaidPrincipalThenCreatesCardCreditForThePaidPart() {
        Fixture fixture = fixture(20, 28);
        Account account = account(fixture.owner());
        UUID transactionId = service.createTransaction(
                purchase(fixture, "120.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        service.payInvoice(fixture.card().getId(), payment(account, "100.00", false), fixture.owner());

        service.deleteTransaction(transactionId, fixture.owner());

        assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("0.00");
        assertThat(cards.findById(fixture.card().getId()).orElseThrow().getCreditBalance())
                .isEqualByComparingTo("100.00");
        assertThat(accounts.findById(account.getId()).orElseThrow().getBalance())
                .isEqualByComparingTo("900.00");
        assertThat(sql.queryForObject("select count(*) from card_refunds where card_id=?",
                Integer.class, fixture.card().getId())).isOne();
        assertThatThrownBy(() -> service.deleteTransaction(transactionId, fixture.owner()))
                .hasMessageContaining("não exceder");

        service.createTransaction(purchase(fixture, "60.00", LocalDate.of(2026, 10, 19), 1), fixture.owner());
        assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("0.00");
        assertThat(cards.findById(fixture.card().getId()).orElseThrow().getCreditBalance())
                .isEqualByComparingTo("40.00");
    }

    @Test
    void partialRefundOfInstallmentsReducesLastOutstandingPrincipalFirst() {
        Fixture fixture = fixture(20, 28);
        UUID transactionId = service.createTransaction(
                purchase(fixture, "90.00", LocalDate.of(2026, 9, 19), 3), fixture.owner());

        service.refundPurchase(transactionId, new BigDecimal("40.00"),
                LocalDate.of(2026, 9, 28), UUID.randomUUID(), fixture.owner());

        assertThat(sql.queryForList("""
                select ct.refunded_amount from card_transactions ct join invoices i on i.id=ct.invoice_id
                where i.card_id=? order by ct.installment
                """, BigDecimal.class, fixture.card().getId()))
                .containsExactly(new BigDecimal("0.00"), new BigDecimal("10.00"), new BigDecimal("30.00"));
        assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("50.00");
        assertThat(service.listAllWithSummary(fixture.owner()).getFirst().availableLimit())
                .isEqualByComparingTo("950.00");
        assertThat(cards.findById(fixture.card().getId()).orElseThrow().getCreditBalance())
                .isEqualByComparingTo("0.00");
    }

    @Test
    void openingDebtCountsCurrentInstallmentOnceAndNeverCreatesPaidHistory() {
        Fixture fixture = fixture(20, 28);
        Account account = account(fixture.owner());
        service.recordOpeningPosition(new CardOpeningPosition(
                fixture.card().getId(), LocalDate.of(2026, 9, 7), YearMonth.of(2026, 9),
                new BigDecimal("200.00"), List.of(
                        new CardOpeningPosition.FutureInstallment(YearMonth.of(2026, 10), new BigDecimal("50.00"), "Futura 1"),
                        new CardOpeningPosition.FutureInstallment(YearMonth.of(2026, 11), new BigDecimal("50.00"), "Futura 2"),
                        new CardOpeningPosition.FutureInstallment(YearMonth.of(2026, 12), new BigDecimal("50.00"), "Futura 3"))), fixture.owner());

        assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("350.00");
        assertThat(sql.queryForObject("""
                select count(*) from card_transactions ct join invoices i on i.id=ct.invoice_id
                where i.card_id=? and ct.origin='OPENING' and ct.paid_amount=0 and ct.installment is null
                """, Integer.class, fixture.card().getId())).isEqualTo(4);
        assertThat(sql.queryForObject("select count(*) from card_opening_batches where card_id=?",
                Integer.class, fixture.card().getId())).isOne();
        assertThat(service.listAllWithSummary(fixture.owner()).getFirst().availableLimit())
                .isEqualByComparingTo("650.00");
        assertThatThrownBy(() -> service.recordOpeningPosition(new CardOpeningPosition(
                fixture.card().getId(), LocalDate.of(2026, 9, 7), YearMonth.of(2026, 9),
                new BigDecimal("200.00"), List.of()), fixture.owner()))
                .hasMessageContaining("já registrada");

        service.payInvoice(fixture.card().getId(), payment(account, "200.00", false), fixture.owner());
        assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("150.00");
        assertThat(service.listAllWithSummary(fixture.owner()).getFirst().availableLimit())
                .isEqualByComparingTo("850.00");
        assertThat(bankTransactions.sumByTypeAndYear(fixture.owner().getId(), TransactionType.EXPENSE, 2026))
                .isEqualByComparingTo("0.00");
    }

    @Test
    void nextInvoiceIncludesRolledBalanceOnlyAfterThePreviousOneWasRolled() {
        Fixture fixture = fixture(20, 28);
        Account account = account(fixture.owner());
        service.createTransaction(purchase(fixture, "200.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        service.createTransaction(purchase(fixture, "50.00", LocalDate.of(2026, 10, 19), 1), fixture.owner());
        assertThat(plannedAmount(fixture, 10)).isEqualByComparingTo("50.00");

        service.payInvoice(fixture.card().getId(), payment(account, "80.00", false), fixture.owner());
        assertThat(plannedAmount(fixture, 10)).isEqualByComparingTo("170.00");
        var details = service.getInvoiceDetails(fixture.card().getId(), 10, 2026, fixture.owner());
        assertThat(details.totalAmount()).isEqualByComparingTo("50.00");
        assertThat(details.carriedAmount()).isEqualByComparingTo("120.00");
        assertThat(details.payableAmount()).isEqualByComparingTo("170.00");

        PayInvoiceDTO settleOctober = new PayInvoiceDTO(account.getId(), new BigDecimal("170.00"),
                LocalDate.of(2026, 10, 28), "10:00", 10, 2026, "CF019 outubro", false);
        service.payInvoice(fixture.card().getId(), settleOctober, fixture.owner());
        assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("0.00");
        assertThat(accounts.findById(account.getId()).orElseThrow().getBalance()).isEqualByComparingTo("750.00");
    }

    @Test
    void paymentRollsBackDebitAndAllocationsWhenTheLastWriteFails() {
        Fixture fixture = fixture(20, 28);
        Account account = account(fixture.owner());
        service.createTransaction(purchase(fixture, "100.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        String cardId = fixture.card().getId().toString();
        sql.execute("""
                create function cf019_reject_allocation() returns trigger language plpgsql as $$
                begin
                  if exists (select 1 from card_transactions ct join invoices i on i.id=ct.invoice_id
                             where ct.id=new.card_transaction_id and i.card_id='%s'::uuid) then
                    raise exception 'CF019 synthetic allocation failure';
                  end if;
                  return new;
                end; $$
                """.formatted(cardId));
        sql.execute("create trigger cf019_fail_alloc before insert on card_payment_allocations "
                + "for each row execute function cf019_reject_allocation()");
        try {
            assertThatThrownBy(() -> service.payInvoice(fixture.card().getId(),
                    payment(account, "100.00", false), fixture.owner()))
                    .hasMessageContaining("CF019 synthetic allocation failure");
            assertThat(accounts.findById(account.getId()).orElseThrow().getBalance())
                    .isEqualByComparingTo("1000.00");
            assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("100.00");
            assertThat(sql.queryForObject("select count(*) from card_payments cp join invoices i on i.id=cp.invoice_id where i.card_id=?",
                    Integer.class, fixture.card().getId())).isZero();
            assertThat(sql.queryForObject("select count(*) from transactions where account_id=?",
                    Integer.class, account.getId())).isZero();
        } finally {
            sql.execute("drop trigger cf019_fail_alloc on card_payment_allocations");
            sql.execute("drop function cf019_reject_allocation()");
        }
    }

    @Test
    void simultaneousPartialRetryWithTheSameOperationIdDebitsOnce() throws Exception {
        Fixture fixture = fixture(20, 28);
        Account account = account(fixture.owner());
        service.createTransaction(purchase(fixture, "200.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        PayInvoiceDTO request = new PayInvoiceDTO(account.getId(), new BigDecimal("100.00"),
                LocalDate.of(2026, 9, 28), "10:00", 9, 2026, "retry", false, UUID.randomUUID());
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
            Callable<String> call = () -> {
                ready.countDown();
                if (!start.await(10, TimeUnit.SECONDS)) throw new AssertionError("start gate");
                try {
                    service.payInvoice(fixture.card().getId(), request, fixture.owner());
                    return "confirmed";
                } catch (com.controlefinanceiro.api.service.exception.BusinessRuleException rejected) {
                    return rejected.getMessage();
                }
            };
            Future<String> first = executor.submit(call);
            Future<String> second = executor.submit(call);
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            assertThat(List.of(first.get(20, TimeUnit.SECONDS), second.get(20, TimeUnit.SECONDS)))
                    .containsExactly("confirmed", "confirmed");
        }
        assertThat(accounts.findById(account.getId()).orElseThrow().getBalance())
                .isEqualByComparingTo("900.00");
        assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("100.00");
    }

    @Autowired org.springframework.context.ApplicationEventPublisher events;
    @Autowired CardPaymentRepository payments;

    private InvoiceCronService closingCron(Invoice invoice) {
        InvoiceRepository limited = mock(InvoiceRepository.class, delegatesTo(invoices));
        doReturn(List.of(invoice)).when(limited).findForClosing(any(LocalDate.class));
        InvoiceCronService cron = new InvoiceCronService();
        ReflectionTestUtils.setField(cron, "invoiceRepository", limited);
        ReflectionTestUtils.setField(cron, "cardRepository", cards);
        ReflectionTestUtils.setField(cron, "transactionRepository", cardTransactions);
        ReflectionTestUtils.setField(cron, "transactionTemplate", transactionTemplate);
        ReflectionTestUtils.setField(cron, "inventoryGuard", inventoryGuard);
        ReflectionTestUtils.setField(cron, "emailService", emailService);
        ReflectionTestUtils.setField(cron, "clock", Clock.fixed(
                Instant.parse("2026-09-20T03:05:00Z"), ZoneId.of("America/Sao_Paulo")));

        ReflectionTestUtils.setField(cron, "events", events);
        ReflectionTestUtils.setField(cron, "payments", payments);
        return cron;
    }

    private PayInvoiceDTO augustPayment(Account account) {
        return new PayInvoiceDTO(account.getId(), new BigDecimal("30.00"),
                LocalDate.of(2026, 9, 21), "10:00", 8, 2026, "CF019 agosto", false);
    }

    @Test
    void lateRollIntoPrepaidClosedCycleRestoresPayablePlanWithoutReopeningPurchases() {
        Fixture f = fixture(20, 28);
        UUID card = f.card().getId();
        Account source = account(f.owner());
        service.createTransaction(purchase(f, "100.00", LocalDate.of(2026, 8, 19), 1), f.owner());
        service.createTransaction(purchase(f, "50.00", LocalDate.of(2026, 9, 19), 1), f.owner());
        service.payInvoice(card, payment(source, "50.00", true), f.owner());
        closingCron(september(f)).processInvoiceClosing();
        assertThat(service.getInvoiceDetails(card, 9, 2026, f.owner()).status()).isEqualTo("PAID");

        service.payInvoice(card, augustPayment(source), f.owner());
        var details = service.getInvoiceDetails(card, 9, 2026, f.owner());
        assertThat(details.status()).isEqualTo("CLOSED");
        assertThat(details.payableAmount()).isEqualByComparingTo("70");
        assertThat(plannedAmount(f, 9)).isEqualByComparingTo("70");
        service.payInvoice(card, payment(source, "70.00", false), f.owner());
        assertThat(outstanding(card)).isZero();
        assertThat(accounts.findById(source.getId()).orElseThrow().getBalance()).isEqualByComparingTo("850");
    }

    @Test
    void lateRollAcrossAlreadyRolledCycleUpdatesTerminalPlan() {
        Fixture f = fixture(20, 28);
        UUID card = f.card().getId();
        Account source = account(f.owner());
        service.createTransaction(purchase(f, "100.00", LocalDate.of(2026, 8, 19), 1), f.owner());
        service.createTransaction(purchase(f, "50.00", LocalDate.of(2026, 9, 19), 1), f.owner());
        service.payInvoice(card, payment(source, "20.00", false), f.owner());
        assertThat(plannedAmount(f, 10)).isEqualByComparingTo("30");
        service.payInvoice(card, augustPayment(source), f.owner());
        assertThat(service.getInvoiceDetails(card, 9, 2026, f.owner()).status()).isEqualTo("ROLLED");
        assertThat(plannedAmount(f, 9)).isZero();
        assertThat(plannedAmount(f, 10)).isEqualByComparingTo("100");
        service.payInvoice(card, new PayInvoiceDTO(source.getId(), new BigDecimal("100.00"),
                LocalDate.of(2026, 10, 28), "10:00", 10, 2026, "CF019 outubro", false), f.owner());
        assertThat(outstanding(card)).isZero();
    }

    @Test
    void refundOfEntireCurrentPurchasePreservesCarriedBalanceInClosedCycle() {
        Fixture f = fixture(20, 28);
        UUID card = f.card().getId();
        Account source = account(f.owner());
        service.createTransaction(purchase(f, "100.00", LocalDate.of(2026, 8, 19), 1), f.owner());
        UUID purchaseId = service.createTransaction(purchase(f, "50.00", LocalDate.of(2026, 9, 19), 1), f.owner());
        closingCron(september(f)).processInvoiceClosing();
        service.payInvoice(card, augustPayment(source), f.owner());
        service.refundPurchase(purchaseId, new BigDecimal("50.00"),
                LocalDate.of(2026, 9, 22), UUID.randomUUID(), f.owner());
        assertThat(service.getInvoiceDetails(card, 9, 2026, f.owner()).status()).isEqualTo("CLOSED");
        assertThat(plannedAmount(f, 9)).isEqualByComparingTo("70");
        service.payInvoice(card, payment(source, "70.00", false), f.owner());
        assertThat(outstanding(card)).isZero();
    }

    private Invoice september(Fixture fixture) {
        return invoices.findForClosing(LocalDate.of(2026, 9, 20)).stream()
                .filter(candidate -> candidate.getCard().getId().equals(fixture.card().getId()))
                .filter(candidate -> candidate.getMonth() == 9 && candidate.getYear() == 2026)
                .findFirst().orElseThrow();
    }

    @Test
    void simultaneousClosingsSendOneEscapedNoticeForTheNetBalance() throws Exception {
        Fixture fixture = fixture(20, 28);
        fixture.card().setName("<b>A&B</b>");
        cards.save(fixture.card());
        service.createTransaction(purchase(fixture, "100.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        service.payInvoice(fixture.card().getId(), payment(account(fixture.owner()), "30.00", true), fixture.owner());
        Invoice invoice = september(fixture);
        InvoiceCronService cron = closingCron(invoice);
        CyclicBarrier start = new CyclicBarrier(2);
        Callable<Void> task = () -> {
            start.await(5, TimeUnit.SECONDS);
            cron.processInvoiceClosing();
            return null;
        };
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            var first = pool.submit(task);
            var second = pool.submit(task);
            first.get(15, TimeUnit.SECONDS);
            second.get(15, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }
        assertThat(invoices.findById(invoice.getId()).orElseThrow().getStatus()).isEqualTo(InvoiceStatus.CLOSED);
        verify(emailService).sendScheduledEmail(eq(fixture.owner().getEmail()), any(), any(),
                argThat(body -> body.contains("70,00") && body.contains("28/09/2026")
                        && body.contains("&lt;b&gt;A&amp;B&lt;/b&gt;") && !body.contains("<b>")),
                eq("invoice:" + invoice.getId() + ":2026-09-20"));
    }

    @Test
    void closingSettledInvoiceReconcilesPlanWithoutChargingOrNotifyingAgain() {
        Fixture fixture = fixture(20, 28);
        Account source = account(fixture.owner());
        service.createTransaction(purchase(fixture, "100.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        service.payInvoice(fixture.card().getId(), payment(source, "100.00", true), fixture.owner());
        Invoice invoice = september(fixture);
        closingCron(invoice).processInvoiceClosing();
        assertThat(invoices.findById(invoice.getId()).orElseThrow().getStatus()).isEqualTo(InvoiceStatus.PAID);
        assertThat(sql.queryForObject("select status from plan_items where card_id=?", String.class,
                fixture.card().getId())).isEqualTo("PAID");
        assertThat(accounts.findById(source.getId()).orElseThrow().getBalance()).isEqualByComparingTo("900");
        verify(emailService, never()).sendScheduledEmail(any(), any(), any(), any(), any());
    }

    @Test
    void creditAppliedAtPurchaseSettlesAtClosingWithoutDuplicatingCashFlow() {
        Fixture fixture = fixture(20, 28);
        fixture.card().setCreditBalance(new BigDecimal("125.00"));
        cards.save(fixture.card());
        service.createTransaction(purchase(fixture, "100.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        Invoice invoice = september(fixture);
        closingCron(invoice).processInvoiceClosing();
        assertThat(invoices.findById(invoice.getId()).orElseThrow().getStatus()).isEqualTo(InvoiceStatus.PAID);
        assertThat(cards.findById(fixture.card().getId()).orElseThrow().getCreditBalance()).isEqualByComparingTo("25");
        assertThat(payments.existsByInvoiceId(invoice.getId())).isFalse();
        verify(emailService, never()).sendScheduledEmail(any(), any(), any(), any(), any());
    }

    @Test
    void prepaymentOfOnlyRolledDebtSettlesEmptyTargetAtClosing() {
        Fixture fixture = fixture(20, 28);
        Account source = account(fixture.owner());
        UUID card = fixture.card().getId();
        service.createTransaction(purchase(fixture, "100.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        service.payInvoice(card, payment(source, "30.00", false), fixture.owner());
        service.payInvoice(card, new PayInvoiceDTO(source.getId(), new BigDecimal("70.00"),
                LocalDate.of(2026, 10, 15), "10:00", 10, 2026, "CF019", true), fixture.owner());
        Invoice target = invoices.findForClosing(LocalDate.of(2026, 10, 20)).stream()
                .filter(i -> i.getCard().getId().equals(card) && i.getMonth() == 10).findFirst().orElseThrow();
        InvoiceCronService cron = closingCron(target);
        ReflectionTestUtils.setField(cron, "clock", Clock.fixed(
                Instant.parse("2026-10-20T03:05:00Z"), ZoneId.of("America/Sao_Paulo")));
        cron.processInvoiceClosing();
        assertThat(invoices.findById(target.getId()).orElseThrow().getStatus()).isEqualTo(InvoiceStatus.PAID);
        assertThat(accounts.findById(source.getId()).orElseThrow().getBalance()).isEqualByComparingTo("900");
        verify(emailService, never()).sendScheduledEmail(any(), any(), any(), any(), any());
    }

    @Test
    void staleSnapshotCannotCloseFutureInvoiceAndCurrentNotificationOptOutWins() {
        Fixture fixture = fixture(20, 28);
        service.createTransaction(purchase(fixture, "100.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        Invoice invoice = september(fixture);
        InvoiceCronService cron = closingCron(invoice);
        sql.update("update invoices set closing_date=date '2026-09-21' where id=?", invoice.getId());
        cron.processInvoiceClosing();
        assertThat(invoices.findById(invoice.getId()).orElseThrow().getStatus()).isEqualTo(InvoiceStatus.OPEN);
        sql.update("update invoices set closing_date=date '2026-09-20' where id=?", invoice.getId());
        fixture.owner().setNotifContas(false);
        users.save(fixture.owner());
        cron.processInvoiceClosing();
        assertThat(invoices.findById(invoice.getId()).orElseThrow().getStatus()).isEqualTo(InvoiceStatus.CLOSED);
        verify(emailService, never()).sendScheduledEmail(any(), any(), any(), any(), any());
    }

    @Test
    void closingCronRetriesAfterRollbackAndNeverClosesOrNotifiesTwice() {
        Fixture fixture = fixture(20, 28);
        service.createTransaction(purchase(fixture, "100.00", LocalDate.of(2026, 9, 19), 1), fixture.owner());
        Invoice invoice = invoices.findForClosing(LocalDate.of(2026, 9, 20)).stream()
                .filter(candidate -> candidate.getCard().getId().equals(fixture.card().getId()))
                .findFirst().orElseThrow();
        InvoiceCronService cron = closingCron(invoice);
        sql.execute("""
                create function cf019_reject_close() returns trigger language plpgsql as $$
                begin
                  if new.id='%s'::uuid and new.status='CLOSED' then
                    raise exception 'CF019 synthetic close failure';
                  end if;
                  return new;
                end; $$
                """.formatted(invoice.getId()));
        sql.execute("create trigger cf019_fail_close before update on invoices "
                + "for each row execute function cf019_reject_close()");
        try {
            assertThatThrownBy(cron::processInvoiceClosing).isInstanceOf(IllegalStateException.class)
                    .hasMessage("Falha ao processar 1 fatura(s)");
            assertThat(invoices.findById(invoice.getId()).orElseThrow().getStatus()).isEqualTo(InvoiceStatus.OPEN);
            verify(emailService, never()).sendScheduledEmail(any(), any(), any(), any(), any());
        } finally {
            sql.execute("drop trigger cf019_fail_close on invoices");
            sql.execute("drop function cf019_reject_close()");
        }
        cron.processInvoiceClosing();
        cron.processInvoiceClosing();
        assertThat(invoices.findById(invoice.getId()).orElseThrow().getStatus()).isEqualTo(InvoiceStatus.CLOSED);
        verify(emailService, times(1)).sendScheduledEmail(any(), any(), any(), any(), any());
        assertThat(sql.queryForObject("select count(*) from card_transactions where invoice_id=?",
                Integer.class, invoice.getId())).isOne();
    }

    @Test
    void differentIntentsAllowEqualPaymentsAndRetryValidatesTheWholeCommand() {
        Fixture fixture=fixture(20,28);Account account=account(fixture.owner());
        service.createTransaction(purchase(fixture,"300.00",LocalDate.of(2026,9,19),1),fixture.owner());
        UUID firstKey=UUID.randomUUID();
        PayInvoiceDTO first=new PayInvoiceDTO(account.getId(),new BigDecimal("100.00"),LocalDate.of(2026,9,28),"10:00",9,2026,"Pagamento",true,firstKey);
        var receipt=service.payInvoice(fixture.card().getId(),first,fixture.owner());
        var second=service.payInvoice(fixture.card().getId(),new PayInvoiceDTO(first.accountId(),first.amount(),first.date(),first.time(),first.month(),first.year(),first.description(),first.isPrepayment(),UUID.randomUUID()),fixture.owner());
        assertThat(second.id()).isNotEqualTo(receipt.id());
        assertThat(service.payInvoice(fixture.card().getId(),first,fixture.owner()).id()).isEqualTo(receipt.id());
        assertThat(service.paymentReceipt(fixture.card().getId(),firstKey,fixture.owner()).id()).isEqualTo(receipt.id());
        for(PayInvoiceDTO changed:List.of(
                new PayInvoiceDTO(first.accountId(),new BigDecimal("99.00"),first.date(),first.time(),9,2026,"Pagamento",true,firstKey),
                new PayInvoiceDTO(first.accountId(),first.amount(),first.date(),"10:01",9,2026,"Pagamento",true,firstKey),
                new PayInvoiceDTO(first.accountId(),first.amount(),first.date(),first.time(),9,2026,"Outro motivo",true,firstKey),
                new PayInvoiceDTO(first.accountId(),first.amount(),first.date(),first.time(),9,2026,"Pagamento",false,firstKey))) {
            assertThatThrownBy(()->service.payInvoice(fixture.card().getId(),changed,fixture.owner()))
                    .isInstanceOf(com.controlefinanceiro.api.service.exception.OperationConflictException.class);
        }
        assertThat(accounts.findById(account.getId()).orElseThrow().getBalance()).isEqualByComparingTo("800.00");
        assertThat(outstanding(fixture.card().getId())).isEqualByComparingTo("100.00");
        assertThat(sql.queryForObject("select count(*) from card_payments where account_id=?",Integer.class,account.getId())).isEqualTo(2);
        var other=fixture(20,28);
        assertThatThrownBy(()->service.paymentReceipt(fixture.card().getId(),firstKey,other.owner())).isInstanceOf(com.controlefinanceiro.api.service.exception.ResourceNotFoundException.class);
    }

    private BigDecimal plannedAmount(Fixture fixture, int month) {
        return sql.queryForObject("""
                select p.amount from plan_items p join monthly_plans m on m.id=p.plan_id
                where m.user_id=? and m.month=? and m.year=2026 and p.card_id=?
                """, BigDecimal.class, fixture.owner().getId(), month, fixture.card().getId());
    }

    private BigDecimal outstanding(UUID cardId) {
        return sql.queryForObject("""
                select coalesce(sum(ct.amount-ct.paid_amount-ct.refunded_amount),0)
                from card_transactions ct join invoices i on i.id=ct.invoice_id
                where i.card_id=? and ct.amount>0
                """, BigDecimal.class, cardId);
    }

    private Account account(User owner) {
        Account account = new Account();
        account.setUser(owner);
        account.setName("Conta CF019");
        account.setType(AccountType.CHECKING);
        account.setBalance(new BigDecimal("1000.00"));
        return accounts.save(account);
    }

    private PayInvoiceDTO payment(Account account, String amount, boolean prepayment) {
        return new PayInvoiceDTO(account.getId(), new BigDecimal(amount),
                LocalDate.of(2026, 9, 28), "10:00", 9, 2026, "CF019", prepayment);
    }

    @Test
    void invoiceEditKeepsCategoryIdentityAndRejectsIncomeOrForeignReplacement() {
        Fixture fixture = fixture(20, 28);
        var owner = fixture.owner();
        var cardId = fixture.card().getId();
        var purchaseId = service.createTransaction(
                purchase(fixture, "15.25", LocalDate.of(2026, 9, 19), 1), owner);
        var detail = service.getInvoiceDetails(cardId, 9, 2026, owner).transactions().getFirst();
        assertThat(detail.categoryId()).isEqualTo(fixture.category().getId());
        var edited = service.updateTransaction(purchaseId, new UpdateCardTransactionDTO("Assinatura", null), owner);
        assertThat(edited.categoryId()).isEqualTo(detail.categoryId());

        Category income = new Category();
        income.setName("Salário");
        income.setType(TransactionType.INCOME);
        income.setUser(owner);
        var incomeId = categories.save(income).getId();
        var foreignId = fixture(20, 28).category().getId();
        assertThatThrownBy(() -> service.updateTransaction(purchaseId,
                new UpdateCardTransactionDTO("Inválido", incomeId), owner))
                .isInstanceOf(com.controlefinanceiro.api.service.exception.BusinessRuleException.class);
        assertThatThrownBy(() -> service.updateTransaction(purchaseId,
                new UpdateCardTransactionDTO("Inválido", foreignId), owner))
                .isInstanceOf(com.controlefinanceiro.api.service.exception.ResourceNotFoundException.class);
        var unchanged = service.getInvoiceDetails(cardId, 9, 2026, owner).transactions().getFirst();
        assertThat(unchanged.description()).isEqualTo("Assinatura");
        assertThat(unchanged.categoryId()).isEqualTo(detail.categoryId());

        Category replacement = new Category();
        replacement.setName("Assinaturas");
        replacement.setType(TransactionType.EXPENSE);
        replacement.setUser(owner);
        var replacementId = categories.save(replacement).getId();
        service.updateTransaction(purchaseId, new UpdateCardTransactionDTO(null, replacementId), owner);
        var saved = service.getInvoiceDetails(cardId, 9, 2026, owner).transactions().getFirst();
        assertThat(saved.categoryId()).isEqualTo(replacementId);
        assertThat(saved.categoryName()).isEqualTo("Assinaturas");
    }

    private List<Installment> installments(UUID cardId) {
        return sql.query("""
                select ct.installment, ct.amount, i.month, i.year
                from card_transactions ct join invoices i on i.id=ct.invoice_id
                where i.card_id=? order by ct.installment
                """, (rs, row) -> new Installment(rs.getInt(1), rs.getBigDecimal(2),
                rs.getInt(3), rs.getInt(4)), cardId);
    }

    private CreateCardTransactionDTO purchase(Fixture fixture, String amount, LocalDate date, int installments) {
        return new CreateCardTransactionDTO("Compra sintética", new BigDecimal(amount), date,
                "12:00", fixture.category().getId(), fixture.card().getId(), installments);
    }

    private Fixture fixture(int closingDay, int dueDay) {
        User owner = new User();
        owner.setNome("CF019 sintético");
        owner.setEmail(UUID.randomUUID() + "@example.invalid");
        owner.setSenha("synthetic");
        owner = users.save(owner);
        CreditCard card = new CreditCard();
        card.setUser(owner);
        card.setName("Cartão sintético");
        card.setLimit(new BigDecimal("1000.00"));
        card.setClosingDay(closingDay);
        card.setDueDay(dueDay);
        card = cards.save(card);
        Category category = new Category();
        category.setUser(owner);
        category.setName("Compras CF019");
        category.setType(TransactionType.EXPENSE);
        category = categories.save(category);
        Category paymentCategory = new Category();
        paymentCategory.setUser(owner);
        paymentCategory.setName(DefaultCategory.PAGAMENTO_FATURA.getName());
        paymentCategory.setType(TransactionType.EXPENSE);
        categories.save(paymentCategory);
        return new Fixture(owner, card, category);
    }

    @Test
    void refundOfLateRollSettlesPrepaidDestinationOnlyAfterLastCent() {
        Fixture f = fixture(20, 28);
        UUID card = f.card().getId();
        Account source = account(f.owner());
        UUID august = service.createTransaction(purchase(f, "100.00", LocalDate.of(2026, 8, 19), 1), f.owner());
        service.createTransaction(purchase(f, "50.00", LocalDate.of(2026, 9, 19), 1), f.owner());
        service.payInvoice(card, payment(source, "50.00", true), f.owner());
        closingCron(september(f)).processInvoiceClosing();
        assertThat(service.getInvoiceDetails(card, 9, 2026, f.owner()).status()).isEqualTo("PAID");
        service.payInvoice(card, augustPayment(source), f.owner());

        LocalDate date = LocalDate.of(2026, 9, 22);
        service.refundPurchase(august, new BigDecimal("69.99"), date, UUID.randomUUID(), f.owner());
        assertThat(service.getInvoiceDetails(card, 9, 2026, f.owner()).status()).isEqualTo("CLOSED");
        assertThat(plannedAmount(f, 9)).isEqualByComparingTo("0.01");
        assertThat(septemberPlanStatus(f)).isEqualTo("PENDING");

        service.refundPurchase(august, new BigDecimal("0.01"), date, UUID.randomUUID(), f.owner());
        var destination = service.getInvoiceDetails(card, 9, 2026, f.owner());
        assertThat(destination.status()).isEqualTo("PAID");
        assertThat(destination.payableAmount()).isZero();
        assertThat(plannedAmount(f, 9)).isZero();
        assertThat(septemberPlanStatus(f)).isEqualTo("PAID");
        assertThat(outstanding(card)).isZero();
        assertThat(accounts.findById(source.getId()).orElseThrow().getBalance()).isEqualByComparingTo("920");
        verify(emailService, never()).sendScheduledEmail(any(), any(), any(), any(), any());
    }

    @Test
    void refundOfRollDoesNotMarkEmptyClosedDestinationAsPaid() {
        Fixture f = fixture(20, 28);
        UUID card = f.card().getId();
        UUID august = service.createTransaction(purchase(f, "100.00", LocalDate.of(2026, 8, 19), 1), f.owner());
        service.payInvoice(card, augustPayment(account(f.owner())), f.owner());
        closingCron(september(f)).processInvoiceClosing();
        service.refundPurchase(august, new BigDecimal("70.00"), LocalDate.of(2026, 9, 22), UUID.randomUUID(), f.owner());
        assertThat(service.getInvoiceDetails(card, 9, 2026, f.owner()).status()).isEqualTo("CLOSED");
        assertThat(plannedAmount(f, 9)).isZero();
        assertThat(septemberPlanStatus(f)).isEqualTo("PENDING");
    }

    private String septemberPlanStatus(Fixture f) {
        return sql.queryForObject("""
                select p.status from plan_items p join monthly_plans m on m.id=p.plan_id
                where m.user_id=? and m.month=9 and m.year=2026 and p.card_id=?
                """, String.class, f.owner().getId(), f.card().getId());
    }

    private record Fixture(User owner, CreditCard card, Category category) {}
    private record Installment(int number, BigDecimal amount, int month, int year) {}
    private record CycleRow(BigDecimal amount, int month, int year, LocalDate closing, LocalDate due) {}
}
