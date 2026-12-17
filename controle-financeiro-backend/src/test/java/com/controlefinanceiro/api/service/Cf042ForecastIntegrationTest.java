package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.account.Account;
import com.controlefinanceiro.api.domain.account.AccountRepository;
import com.controlefinanceiro.api.domain.account.AccountType;
import com.controlefinanceiro.api.domain.card.CreditCard;
import com.controlefinanceiro.api.domain.card.Invoice;
import com.controlefinanceiro.api.domain.card.InvoiceStatus;
import com.controlefinanceiro.api.domain.event.InvoiceChangedEvent;
import com.controlefinanceiro.api.service.listener.InvoicePlanningListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.locks.LockSupport;
import com.controlefinanceiro.api.domain.planning.PlanItem;
import com.controlefinanceiro.api.domain.planning.MonthlyPlanRepository;
import com.controlefinanceiro.api.domain.planning.PlanItemStatus;
import com.controlefinanceiro.api.domain.planning.dto.CreatePlanItemDTO;
import com.controlefinanceiro.api.domain.planning.dto.MonthlyPlanDTO;
import com.controlefinanceiro.api.domain.planning.dto.PlanItemDTO;
import com.controlefinanceiro.api.domain.planning.dto.UpdateIncomeDTO;
import com.controlefinanceiro.api.domain.planning.dto.UpdatePlanItemDTO;
import com.controlefinanceiro.api.domain.transaction.TransactionStatus;
import com.controlefinanceiro.api.domain.transaction.TransactionType;
import com.controlefinanceiro.api.domain.transaction.dto.CreateTransactionDTO;
import com.controlefinanceiro.api.domain.transaction.dto.SettleTransactionDTO;
import com.controlefinanceiro.api.domain.transaction.dto.TransactionResponseDTO;
import com.controlefinanceiro.api.domain.transaction.dto.UpdateTransactionDTO;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.service.exception.BusinessRuleException;
import com.controlefinanceiro.api.service.exception.InvalidFieldException;
import com.controlefinanceiro.api.service.exception.OperationConflictException;
import com.controlefinanceiro.api.support.PostgresIntegrationTest;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.data.domain.PageRequest;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Transactional
@Import(Cf042ForecastIntegrationTest.Calendar.class)
class Cf042ForecastIntegrationTest extends PostgresIntegrationTest {
    @TestConfiguration(proxyBeanMethods = false)
    static class Calendar {
        @Bean @Primary Clock forecastClock() {
            // Last second of February 2028 in São Paulo, already March in UTC.
            return Clock.fixed(Instant.parse("2028-03-01T02:59:59Z"), ZoneId.of("America/Sao_Paulo"));
        }
    }

    @Autowired PlanningService planning;
    @Autowired InvoicePlanningListener invoices;
    @Autowired TransactionTemplate transactions;
    @Autowired JdbcTemplate jdbc;
    @Autowired MonthlyPlanRepository monthlyPlans;
    @Autowired TransactionService ledger;
    @Autowired UserRepository users;
    @Autowired AccountRepository accounts;
    @Autowired EntityManager em;
    private User owner;
    private UUID accountId;

    @BeforeEach
    void fixture() {
        owner = new User();
        owner.setNome("CF042");
        owner.setEmail("cf042-" + UUID.randomUUID() + "@example.test");
        owner.setSenha("synthetic-never-authenticated");
        users.saveAndFlush(owner);
        Account account = new Account();
        account.setName("Sintética");
        account.setUser(owner);
        account.setType(AccountType.CHECKING);
        account.setBalance(new BigDecimal("1000.00"));
        accountId = accounts.saveAndFlush(account).getId();
    }

    @ParameterizedTest
    @CsvSource({
        "2027-01-28, 2027-02-28", "2027-01-29, 2027-02-28",
        "2027-01-30, 2027-02-28", "2027-01-31, 2027-02-28",
        "2028-01-28, 2028-02-28", "2028-01-29, 2028-02-29",
        "2028-01-30, 2028-02-29", "2028-01-31, 2028-02-29",
        "2027-12-31, 2028-01-31", "2028-03-31, 2028-04-30"
    })
    void monthlyCopyBoundsCivilDayAndResetsStatus(LocalDate source, LocalDate target) {
        var original = planItem("Assinatura", source);
        reload();
        planning.copyFromPreviousMonth(owner, target.getMonthValue(), target.getYear());
        var copy = month(target).items().getFirst();
        assertThat(copy.id()).isNotEqualTo(original.id());
        assertThat(copy.dueDate()).isEqualTo(target);
        assertThat(copy.status()).isEqualTo(PlanItemStatus.PENDING);
        assertThat(copy.amount()).isEqualByComparingTo("123.45");
        assertThat(month(source).items()).containsExactly(original);
        assertThat(rows(target.getMonthValue(), target.getYear())).isEmpty();
        assertBalance("1000.00");
    }

    @Test
    void editAndDeleteSinglePlanOccurrenceLeaveOriginalAndOtherInstallmentsUntouched() {
        LocalDate december = LocalDate.parse("2027-12-31");
        LocalDate january = LocalDate.parse("2028-01-31");
        planning.updateIncomeForecast(owner, new UpdateIncomeDTO(12, 2027, new BigDecimal("500.50")));
        planItem("Curso 1/2", december);
        planItem("Livro 3/3", december);
        planItem("Aluguel", december);
        reload();
        planning.copyFromPreviousMonth(owner, 1, 2028);
        MonthlyPlanDTO copy = month(january);
        assertThat(copy.incomeForecast()).isEqualByComparingTo("500.50");
        assertThat(copy.items()).extracting(PlanItemDTO::description)
                .containsExactlyInAnyOrder("Curso 2/2", "Aluguel");
        assertThat(copy.items()).extracting(PlanItemDTO::amount)
                .containsExactly(new BigDecimal("123.45"), new BigDecimal("123.45"));
        UUID rent = copy.items().stream().filter(i -> i.description().equals("Aluguel"))
                .findFirst().orElseThrow().id();
        UpdatePlanItemDTO edit = new UpdatePlanItemDTO();
        edit.setDueDate(LocalDate.parse("2028-01-28"));
        edit.setAmount(new BigDecimal("150.55"));
        planning.updateItem(rent, edit, owner);
        assertThat(month(january).items()).filteredOn(i -> i.id().equals(rent)).singleElement().satisfies(i -> {
            assertThat(i.dueDate()).isEqualTo("2028-01-28");
            assertThat(i.amount()).isEqualByComparingTo("150.55");
        });
        reload(); // O DELETE é outra requisição, sem a coleção gerenciada pela leitura anterior.
        planning.delete(rent, owner);
        assertThat(month(january).items()).extracting(PlanItemDTO::description).containsExactly("Curso 2/2");
        assertThat(month(december).items()).extracting(PlanItemDTO::description)
                .containsExactlyInAnyOrder("Aluguel", "Curso 1/2", "Livro 3/3");
        assertBalance("1000.00");
    }

    @Test
    void readingEmptyMonthBeforeCopyMustNotChangeProjectedIncome() {
        planning.updateIncomeForecast(owner, new UpdateIncomeDTO(12, 2027, new BigDecimal("500.50")));
        planItem("Aluguel", LocalDate.parse("2027-12-30"));
        LocalDate january = LocalDate.parse("2028-01-01");
        assertThat(month(january).items()).isEmpty();
        reload();
        planning.copyFromPreviousMonth(owner, 1, 2028);
        MonthlyPlanDTO target = month(january);
        assertThat(target.items()).hasSize(1);
        assertThat(target.incomeForecast()).isEqualByComparingTo("500.50");
    }

    @Test
    void visitingUnusedMonthDoesNotWriteAPlan() {
        var empty = month(LocalDate.parse("2028-03-01"));
        assertThat(empty.items()).isEmpty();
        assertThat(empty.incomeForecast()).isZero();
        reload();
        assertThat(monthlyPlans.findByUserIdAndMonthAndYear(owner.getId(), 3, 2028)).isEmpty();
    }

    @Test
    void copyNeverMergesOrDuplicatesExistingManualItems() {
        LocalDate source = LocalDate.parse("2027-12-31");
        LocalDate target = LocalDate.parse("2028-01-31");
        planItem("Mesmo nome", source);
        planItem("Outra origem", source);
        var manual = planItem("Mesmo nome", target);
        reload();
        assertThatThrownBy(() -> planning.copyFromPreviousMonth(owner, 1, 2028))
                .isInstanceOf(BusinessRuleException.class);
        assertThat(month(target).items()).containsExactly(manual);
    }

    @Test
    void repeatedCopyPreservesBothHomonymsAndRejectsSecondImport() {
        LocalDate source = LocalDate.parse("2027-12-31");
        LocalDate target = LocalDate.parse("2028-01-31");
        planItem("Mesmo nome", source);
        planItem("Mesmo nome", source);
        reload();
        planning.copyFromPreviousMonth(owner, 1, 2028);
        var first = month(target).items();
        assertThat(first).hasSize(2).extracting(PlanItemDTO::id).doesNotHaveDuplicates();
        assertThatThrownBy(() -> planning.copyFromPreviousMonth(owner, 1, 2028))
                .isInstanceOf(BusinessRuleException.class);
        assertThat(month(target).items()).containsExactlyInAnyOrderElementsOf(first);
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentCopiesIntoEmptyMonthCreateOnlyOneBatchAndManualAdditionRemainsPossible() throws Exception {
        // Two independent commits require a fixture outside the test transaction.
        planItem("Janeiro", LocalDate.parse("2028-01-31"));
        CyclicBarrier start = new CyclicBarrier(2);
        Callable<String> copy = () -> {
            start.await(10, TimeUnit.SECONDS);
            try {
                planning.copyFromPreviousMonth(owner, 2, 2028);
                return "imported";
            } catch (BusinessRuleException conflict) {
                assertThat(conflict.getMessage()).contains("itens manuais");
                return "conflict";
            }
        };
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(copy);
            var b = pool.submit(copy);
            assertThat(List.of(a.get(20, TimeUnit.SECONDS), b.get(20, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder("imported", "conflict");
        }
        planItem("Manual", LocalDate.parse("2028-02-28"));
        assertThat(planning.getPlanByMonth(owner, 2, 2028).items())
                .extracting(PlanItemDTO::description).containsExactlyInAnyOrder("Janeiro", "Manual");
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void firstManualItemIncomeAndCopyCompeteForOneMonthWithoutLosingManualData() throws Exception {
        planItem("Origem", LocalDate.parse("2027-12-31"));
        CyclicBarrier start = new CyclicBarrier(3);
        try (var pool = Executors.newFixedThreadPool(3)) {
            var copy = pool.submit(() -> {
                start.await(10, TimeUnit.SECONDS);
                try {
                    planning.copyFromPreviousMonth(owner, 1, 2028);
                    return true;
                } catch (BusinessRuleException conflict) {
                    assertThat(conflict.getMessage()).contains("itens manuais");
                    return false;
                }
            });
            var item = pool.submit(() -> {
                start.await(10, TimeUnit.SECONDS);
                return planItem("Manual", LocalDate.parse("2028-01-28"));
            });
            var income = pool.submit(() -> {
                start.await(10, TimeUnit.SECONDS);
                planning.updateIncomeForecast(owner, new UpdateIncomeDTO(1, 2028, new BigDecimal("400.01")));
                return true;
            });
            boolean imported = copy.get(20, TimeUnit.SECONDS);
            PlanItemDTO manual = item.get(20, TimeUnit.SECONDS);
            assertThat(income.get(20, TimeUnit.SECONDS)).isTrue();
            MonthlyPlanDTO result = planning.getPlanByMonth(owner, 1, 2028);
            assertThat(result.incomeForecast()).isEqualByComparingTo("400.01");
            assertThat(result.items()).contains(manual);
            assertThat(result.items()).extracting(PlanItemDTO::description)
                    .containsExactlyInAnyOrderElementsOf(imported ? List.of("Origem", "Manual") : List.of("Manual"));
        }
    }

    @Test
    void invoiceOnlyTargetCanImportManualItemsWithoutDuplicatingCardLines() {
        CreditCard card = new CreditCard();
        card.setName("Cartão sintético");
        card.setClosingDay(5);
        card.setDueDay(12);
        card.setUser(owner);
        em.persist(card);
        var sourceInvoice = planItem("Fatura anterior", LocalDate.parse("2027-12-12"));
        var targetInvoice = planItem("Fatura atual", LocalDate.parse("2028-01-12"));
        em.find(PlanItem.class, sourceInvoice.id()).setCard(card);
        em.find(PlanItem.class, targetInvoice.id()).setCard(card);
        planItem("Despesa manual", LocalDate.parse("2027-12-15"));
        reload();
        planning.copyFromPreviousMonth(owner, 1, 2028);
        var copied = month(LocalDate.parse("2028-01-01")).items();
        assertThat(copied).extracting(PlanItemDTO::description)
                .containsExactlyInAnyOrder("Fatura atual", "Despesa manual");
        assertThat(copied).filteredOn(i -> i.cardId() != null).singleElement().satisfies(i -> {
            assertThat(i.id()).isEqualTo(targetInvoice.id());
            assertThat(i.cardId()).isEqualTo(card.getId());
        });
    }

    @ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(booleans = {true, false})
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void invoiceAndCopyShareTheFirstMonthRegardlessOfInsertionOrder(boolean invoiceFirst) throws Exception {
        planItem("Manual", LocalDate.parse("2028-01-31"));
        CreditCard card = new CreditCard();
        card.setName("CF042");
        card.setUser(owner);
        card.setClosingDay(5);
        card.setDueDay(12);
        Invoice invoice = new Invoice();
        invoice.setMonth(2);
        invoice.setYear(2028);
        invoice.setStatus(InvoiceStatus.OPEN);
        invoice.setCard(card);
        transactions.executeWithoutResult(status -> {
            em.persist(card);
            em.persist(invoice);
        });
        Runnable automatic = () -> invoices.onInvoiceChanged(new InvoiceChangedEvent(invoice));
        Runnable manual = () -> planning.copyFromPreviousMonth(owner, 2, 2028);
        Runnable first = invoiceFirst ? automatic : manual;
        Runnable second = invoiceFirst ? manual : automatic;
        AtomicInteger waitingPid = new AtomicInteger();
        try (var pool = Executors.newSingleThreadExecutor()) {
            var completion = transactions.execute(status -> {
                first.run();
                em.flush();
                var waiter = pool.submit(() -> transactions.executeWithoutResult(other -> {
                    waitingPid.set(jdbc.queryForObject("select pg_backend_pid()", Integer.class));
                    second.run();
                }));
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
                while (System.nanoTime() < deadline && !waiter.isDone()) {
                    if (waitingPid.get() > 0 && Boolean.TRUE.equals(jdbc.queryForObject(
                            "select pg_backend_pid() = any(pg_blocking_pids(?))", Boolean.class, waitingPid.get()))) {
                        return waiter;
                    }
                    LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(10));
                }
                throw new AssertionError("Nenhuma disputa pela mesma competência foi observada");
            });
            completion.get(20, TimeUnit.SECONDS);
        }
        assertThat(planning.getPlanByMonth(owner, 2, 2028).items())
                .extracting(PlanItemDTO::description).containsExactlyInAnyOrder("Manual", "Fatura CF042");
    }

    @ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"IPTU (2/2", "IPTU 2/2)"})
    void unmatchedParenthesisIsLiteral(String description) {
        planItem(description, LocalDate.parse("2028-01-20"));
        reload();
        planning.copyFromPreviousMonth(owner, 2, 2028);
        assertThat(month(LocalDate.parse("2028-02-01")).items())
                .extracting(PlanItemDTO::description).containsExactly(description);
    }

    @Test
    void missingDueDateRejectsCopyWithoutInventingADay() {
        var legacy = planItem("Legado", LocalDate.parse("2028-01-20"));
        em.find(PlanItem.class, legacy.id()).setDueDate(null);
        reload();
        assertThatThrownBy(() -> planning.copyFromPreviousMonth(owner, 2, 2028))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("vencimento");
    }

    @Test
    void incrementBeyondDescriptionLimitRejectsInsteadOfTruncating() {
        planItem("A".repeat(250) + " 9/10", LocalDate.parse("2028-01-20"));
        reload();
        assertThatThrownBy(() -> {
            planning.copyFromPreviousMonth(owner, 2, 2028);
            em.flush();
        }).isInstanceOf(BusinessRuleException.class).hasMessageContaining("255");
    }

    @Test
    void explicitlyConfiguredZeroIncomeSurvivesCopy() {
        planning.updateIncomeForecast(owner, new UpdateIncomeDTO(12, 2027, new BigDecimal("500.50")));
        planItem("Aluguel", LocalDate.parse("2027-12-30"));
        planning.updateIncomeForecast(owner, new UpdateIncomeDTO(1, 2028, BigDecimal.ZERO));
        reload();
        planning.copyFromPreviousMonth(owner, 1, 2028);
        assertThat(month(LocalDate.parse("2028-01-01")).incomeForecast()).isZero();
    }

    @ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {
        "Referência 99999999999999999999/3", "Referência 2/99999999999999999999",
        "Referência 0/3", "Referência 7/3", "Referência 0/0"
    })
    void outOfRangeInstallmentLikeTextIsStillAnOrdinaryDescription(String description) {
        planItem(description, LocalDate.parse("2028-01-30"));
        reload();
        planning.copyFromPreviousMonth(owner, 2, 2028);
        assertThat(month(LocalDate.parse("2028-02-29")).items())
                .extracting(PlanItemDTO::description).containsExactly(description);
    }

    @Test
    void planEditCannotCrossCompetence() {
        var planned = planItem("Conta", LocalDate.parse("2028-02-29"));
        UpdatePlanItemDTO edit = new UpdatePlanItemDTO();
        edit.setDueDate(LocalDate.parse("2028-03-01"));
        assertThatThrownBy(() -> planning.updateItem(planned.id(), edit, owner))
                .isInstanceOf(InvalidFieldException.class);
    }

    @Test
    void onlyEditedForecastMovesAndDefaultMonthUsesTheProductCalendar() {
        var first = forecast("2028-01-31");
        var second = forecast("2028-01-31");
        var change = new UpdateTransactionDTO();
        change.setDate(LocalDate.parse("2028-02-29"));
        ledger.update(first.id(), change, owner);
        assertThat(rows(1, 2028)).extracting(TransactionResponseDTO::id).containsExactly(second.id());
        assertThat(rows(null, null)).singleElement().satisfies(row -> {
            assertThat(row.id()).isEqualTo(first.id());
            assertThat(row.date()).isEqualTo("2028-02-29");
            assertThat(row.dueDate()).isEqualTo("2028-02-29");
            assertThat(row.status()).isEqualTo(TransactionStatus.PENDING);
            assertThat(row.cashDelta()).isZero();
        });
        ledger.delete(first.id(), owner);
        assertThat(rows(2, 2028)).isEmpty();
        assertThat(rows(1, 2028)).hasSize(1);
        assertBalance("1000.00");
    }

    @Test
    void crossYearPartialSettlementReplaysOnceAndOnlyCountsInCashMonth() {
        var due = forecast("2027-12-31");
        var partial = command("40.01", "2028-01-01", 1);
        var first = ledger.settle(due.id(), partial, owner);
        reload();
        assertThat(ledger.settle(due.id(), partial, owner).id()).isEqualTo(first.id());
        assertThat(ledger.receipt(partial.operationId(), owner).id()).isEqualTo(first.id());
        assertThat(rows(12, 2027)).singleElement().satisfies(row -> {
            assertThat(row.status()).isEqualTo(TransactionStatus.PARTIALLY_SETTLED);
            assertThat(row.settledAmount()).isEqualByComparingTo("40.01");
            assertThat(row.remainingAmount()).isEqualByComparingTo("59.99");
            assertThat(row.cashDelta()).isZero();
        });
        assertThat(rows(1, 2028)).singleElement().satisfies(row -> {
            assertThat(row.settlementOfId()).isEqualTo(due.id());
            assertThat(row.dueDate()).isEqualTo("2027-12-31");
            assertThat(row.date()).isEqualTo("2028-01-01");
            assertThat(row.cashDelta()).isEqualByComparingTo("-40.01");
        });
        assertBalance("959.99");
        var finalCommand = command("59.99", "2028-02-29", 2);
        var last = ledger.settle(due.id(), finalCommand, owner);
        reload();
        assertThat(ledger.settle(due.id(), finalCommand, owner).id()).isEqualTo(last.id());
        assertThat(rows(12, 2027)).singleElement().satisfies(row -> {
            assertThat(row.status()).isEqualTo(TransactionStatus.FULFILLED);
            assertThat(row.remainingAmount()).isZero();
            assertThat(row.settledAmount()).isEqualByComparingTo("100.00");
        });
        assertExits(12, 2027, "0.00");
        assertExits(1, 2028, "40.01");
        assertExits(2, 2028, "59.99");
        assertBalance("900.00");
        assertThatThrownBy(() -> ledger.settle(due.id(), command("0.01", "2028-02-29", 3), owner))
                .isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void cancelAfterPartialRetainsCashAndClosesOnlyTheRemainder() {
        var due = forecast("2028-01-31");
        ledger.settle(due.id(), command("0.01", "2028-02-29", 1), owner);
        ledger.delete(due.id(), owner);
        assertThat(rows(1, 2028)).singleElement().satisfies(row -> {
            assertThat(row.status()).isEqualTo(TransactionStatus.CANCELLED);
            assertThat(row.remainingAmount()).isZero();
            assertThat(row.settledAmount()).isEqualByComparingTo("0.01");
        });
        assertBalance("999.99");
        assertExits(2, 2028, "0.01");
        assertThatThrownBy(() -> ledger.settle(due.id(), command("99.99", "2028-02-29", 2), owner))
                .isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void changingAmountCannotReuseASettlementReceipt() {
        var due = forecast("2028-02-28");
        ledger.settle(due.id(), command("10.00", "2028-02-29", 1), owner);
        reload();
        assertThatThrownBy(() -> ledger.settle(due.id(), command("10.01", "2028-02-29", 1), owner))
                .isInstanceOf(OperationConflictException.class);
    }

    private void reload() {
        em.flush();
        em.clear();
    }

    private PlanItemDTO planItem(String name, LocalDate due) {
        return planning.createItem(new CreatePlanItemDTO(name, new BigDecimal("123.45"), due,
                null, PlanItemStatus.PAID), owner);
    }

    private MonthlyPlanDTO month(LocalDate date) {
        reload();
        return planning.getPlanByMonth(owner, date.getMonthValue(), date.getYear());
    }

    private TransactionResponseDTO forecast(String date) {
        return ledger.create(new CreateTransactionDTO("Conta", new BigDecimal("100.00"),
                LocalDate.parse(date), null, TransactionType.EXPENSE, accountId, null, false), owner);
    }

    private SettleTransactionDTO command(String amount, String date, long sequence) {
        return new SettleTransactionDTO(new BigDecimal(amount), LocalDate.parse(date), "00:00",
                new UUID(42L, sequence));
    }

    private List<TransactionResponseDTO> rows(Integer month, Integer year) {
        reload();
        return ledger.listAllFiltered(owner, month, year, null, accountId, PageRequest.of(0, 20)).getContent();
    }

    private void assertBalance(String value) {
        reload();
        assertThat(accounts.findById(accountId).orElseThrow().getBalance()).isEqualByComparingTo(value);
    }

    private void assertExits(int month, int year, String expected) {
        var observed = ledger.getCashSummary(owner, month, year, null, accountId).observed();
        assertThat(observed.entries()).isZero();
        assertThat(observed.exits()).isEqualByComparingTo(expected);
    }
}
