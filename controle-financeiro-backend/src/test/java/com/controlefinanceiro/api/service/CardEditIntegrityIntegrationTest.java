package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.account.AccountType;
import com.controlefinanceiro.api.domain.account.dto.CreateAccountDTO;
import com.controlefinanceiro.api.domain.card.dto.*;
import com.controlefinanceiro.api.domain.category.Category;
import com.controlefinanceiro.api.domain.category.dto.CreateCategoryDTO;
import com.controlefinanceiro.api.domain.category.CategoryRepository;
import com.controlefinanceiro.api.domain.transaction.TransactionType;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.service.exception.BusinessRuleException;
import com.controlefinanceiro.api.service.exception.ResourceNotFoundException;
import com.controlefinanceiro.api.support.PostgresIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.locks.LockSupport;

import static org.assertj.core.api.Assertions.*;

@Import(Cf021ReportingIntegrationTest.FixedClock.class)
class CardEditIntegrityIntegrationTest extends PostgresIntegrationTest {
    @Autowired UserRepository users;
    @Autowired CategoryRepository categories;
    @Autowired CategoryService categoryService;
    @Autowired CreditCardService cards;
    @Autowired AccountService accounts;
    @Autowired TransactionTemplate transactions;
    @Autowired JdbcTemplate sql;
    private static final LocalDate DAY = LocalDate.of(2026, 9, 19);
    private User owner;
    private UUID card;
    private UUID expense;

    @BeforeEach
    void prepare() {
        owner = user();
        card = cards.createCard(new CreateCardDTO("Cartão", "1234", new BigDecimal("1000"),
                20, 28, "Visa", null), owner).id();
        expense = category(owner, TransactionType.EXPENSE);
    }

    @Test
    void rejectsIncomeCategoryBeforeCreatingAnyDebt() {
        UUID income = category(owner, TransactionType.INCOME);
        assertThatThrownBy(() -> purchase(income)).isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("categoria de despesa");
        assertThat(cards.getInvoiceDetails(card, 9, 2026, owner).transactions()).isEmpty();
    }

    @Test
    void foreignCategoryAndInvalidEditDoNotChangePurchase() {
        UUID foreign = category(user(), TransactionType.EXPENSE);
        assertThatThrownBy(() -> purchase(foreign)).isInstanceOf(ResourceNotFoundException.class);
        UUID id = purchase(expense);
        UUID income = category(owner, TransactionType.INCOME);
        assertThatThrownBy(() -> cards.updateTransaction(id, new UpdateCardTransactionDTO("Outra", income), owner))
                .isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> cards.updateTransaction(id, new UpdateCardTransactionDTO("Outra", foreign), owner))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThat(cards.getInvoiceDetails(card, 9, 2026, owner).transactions()).singleElement().satisfies(line -> {
            assertThat(line.description()).isEqualTo("Compra");
            assertThat(line.categoryId()).isEqualTo(expense);
        });
    }

    @Test
    void editWaitingForPrepaymentKeepsAllocationAndReceipt() throws Exception {
        UUID id = purchase(expense);
        UUID source = accounts.create(new CreateAccountDTO("Conta", AccountType.CHECKING,
                new BigDecimal("100.00"), "#123456", DAY), owner).id();
        UUID operation = UUID.randomUUID();
        var payment = new PayInvoiceDTO(source, new BigDecimal("30.00"), DAY, "13:20",
                9, 2026, "Antecipação", true, operation);
        AtomicInteger pid = new AtomicInteger();
        try (var pool = Executors.newSingleThreadExecutor()) {
            var pending = transactions.execute(status -> {
                cards.payInvoice(card, payment, owner);
                var waiter = pool.submit(() -> transactions.execute(other -> {
                    pid.set(sql.queryForObject("select pg_backend_pid()", Integer.class));
                    return cards.updateTransaction(id, new UpdateCardTransactionDTO("Editada", null), owner);
                }));
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(4);
                while (System.nanoTime() < deadline && !waiter.isDone()) {
                    if (pid.get() > 0 && Boolean.TRUE.equals(sql.queryForObject(
                            "select pg_backend_pid() = any(pg_blocking_pids(?))", Boolean.class, pid.get()))) {
                        return waiter;
                    }
                    LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(10));
                }
                throw new AssertionError("A edição não aguardou a antecipação");
            });
            assertThat(pending.get(10, TimeUnit.SECONDS).description()).isEqualTo("Editada");
        }
        assertThat(accounts.position(owner).totalBalance()).isEqualTo("70.00");
        assertThat(cards.paymentReceipt(card, operation, owner).amount()).isEqualByComparingTo("30");
        var invoice = cards.getInvoiceDetails(card, 9, 2026, owner);
        assertThat(invoice.payments()).hasSize(1);
        assertThat(invoice.transactions()).singleElement().satisfies(line -> {
            assertThat(line.description()).isEqualTo("Editada");
            assertThat(line.paidAmount()).isEqualByComparingTo("30");
            assertThat(line.remainingAmount()).isEqualByComparingTo("70");
        });
        assertThat(invoice.payableAmount()).isEqualByComparingTo("70");
    }

    @Test
    void linkedCategoryKeepsTypeAndAllowsCosmeticChanges() {
        purchase(expense);
        assertProtectedCategory();
        var renamed = categoryService.update(expense, change(TransactionType.EXPENSE), owner);
        assertThat(renamed.name()).isEqualTo("Nova");
        var other = user();
        assertThatThrownBy(() -> categoryService.delete(expense, other)).isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> categoryService.update(expense, change(TransactionType.INCOME), other))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void refundAloneProtectsOriginalCategoryAfterPurchaseReclassification() {
        var id = purchase(expense);
        cards.refundPurchase(id, BigDecimal.ONE, DAY, UUID.randomUUID(), owner);
        var replacement = category(owner, TransactionType.EXPENSE);
        cards.updateTransaction(id, new UpdateCardTransactionDTO(null, replacement), owner);
        assertThat(sql.queryForList("select id from card_transactions where category_id=?", expense)).isEmpty();
        assertProtectedCategory();
        assertThat(sql.queryForList("select id from card_refunds where category_id=?", expense)).hasSize(1);
    }

    @Test
    void unusedCategoryCanChangeTypeAndBeDeleted() {
        assertThat(categoryService.update(expense, change(TransactionType.INCOME), owner).type())
                .isEqualTo(TransactionType.INCOME);
        categoryService.delete(expense, owner);
        assertThat(categories.existsById(expense)).isFalse();
    }

    private CreateCategoryDTO change(TransactionType type) {
        return new CreateCategoryDTO("Nova", "icon", "#112233", type);
    }

    private void assertProtectedCategory() {
        assertThatThrownBy(() -> categoryService.update(expense, change(TransactionType.INCOME), owner))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("histórico de cartão");
        assertThatThrownBy(() -> categoryService.delete(expense, owner))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("histórico de cartão");
        var kept = categories.findById(expense).orElseThrow();
        assertThat(kept.getName()).isEqualTo("EXPENSE");
        assertThat(kept.getType()).isEqualTo(TransactionType.EXPENSE);
    }

    @Test
    void typeChangeWaitsForUncommittedPurchaseAndRechecksHistory() {
        assertBlockedThenRejected(() -> purchase(expense),
                () -> categoryService.update(expense, change(TransactionType.INCOME), owner));
        assertProtectedCategory();
    }

    @Test
    void purchaseWaitsForTypeChangeAndRechecksExpenseType() {
        assertBlockedThenRejected(() -> categoryService.update(expense, change(TransactionType.INCOME), owner),
                () -> purchase(expense));
        assertThat(sql.queryForList("select id from card_transactions where category_id=?", expense)).isEmpty();
    }

    private void assertBlockedThenRejected(Runnable first, Runnable second) {
        AtomicInteger pid = new AtomicInteger();
        try (var pool = Executors.newSingleThreadExecutor()) {
            var pending = transactions.execute(status -> {
                first.run();
                var waiter = pool.submit(() -> transactions.executeWithoutResult(other -> {
                    pid.set(sql.queryForObject("select pg_backend_pid()", Integer.class));
                    second.run();
                }));
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(4);
                while (System.nanoTime() < deadline && !waiter.isDone()) {
                    if (pid.get() > 0 && Boolean.TRUE.equals(sql.queryForObject(
                            "select pg_backend_pid() = any(pg_blocking_pids(?))", Boolean.class, pid.get()))) {
                        return waiter;
                    }
                    LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(10));
                }
                throw new AssertionError("O segundo comando não aguardou o primeiro");
            });
            assertThatThrownBy(() -> pending.get(10, TimeUnit.SECONDS)).hasCauseInstanceOf(BusinessRuleException.class);
        }
    }

    private UUID purchase(UUID category) {
        return cards.createTransaction(new CreateCardTransactionDTO("Compra", new BigDecimal("100.00"),
                DAY, "12:00", category, card, 1), owner);
    }

    private User user() {
        var user = new User();
        user.setNome("Teste");
        user.setEmail(UUID.randomUUID() + "@example.invalid");
        user.setSenha("synthetic");
        return users.save(user);
    }

    private UUID category(User user, TransactionType type) {
        var category = new Category();
        category.setName(type.name());
        category.setType(type);
        category.setUser(user);
        return categories.save(category).getId();
    }
}
