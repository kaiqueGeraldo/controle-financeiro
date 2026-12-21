package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.account.Account;
import com.controlefinanceiro.api.domain.account.AccountRepository;
import com.controlefinanceiro.api.domain.account.AccountType;
import com.controlefinanceiro.api.domain.account.OpeningBalanceOrigin;
import com.controlefinanceiro.api.domain.transaction.Transaction;
import com.controlefinanceiro.api.domain.transaction.TransactionOrigin;
import com.controlefinanceiro.api.domain.transaction.TransactionRepository;
import com.controlefinanceiro.api.domain.transaction.TransactionType;
import com.controlefinanceiro.api.domain.transaction.TransferDirection;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.support.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;

import static com.controlefinanceiro.api.domain.transaction.TransactionType.*;
import static org.assertj.core.api.Assertions.*;

@Transactional
class WeeklyCashSummaryIntegrationTest extends PostgresIntegrationTest {
    private static final LocalDate MONDAY = LocalDate.of(2024, 12, 30);
    private static final LocalDate SUNDAY = MONDAY.plusDays(6);

    @Autowired WeeklyCashSummary summary;
    @Autowired UserRepository users;
    @Autowired AccountRepository accounts;
    @Autowired TransactionRepository transactions;

    @Test
    void consolidatesRealizedCashAcrossYearsWithoutOpeningForecastOrInternalLegs() {
        User owner = user();
        Account a = account(owner);
        Account b = account(owner);
        add(account(user()), MONDAY, INCOME, TransactionOrigin.USER, "3000");
        add(a, MONDAY, INCOME, TransactionOrigin.ACCOUNT_OPENING, "800");
        add(a, MONDAY.minusDays(1), INCOME, TransactionOrigin.USER, "300");
        add(a, SUNDAY.plusDays(1), EXPENSE, TransactionOrigin.USER, "400");
        Transaction forecast = add(a, MONDAY.minusDays(2), INCOME, TransactionOrigin.USER, "90");
        forecast.setPaid(false);
        Transaction settlement = add(a, MONDAY, INCOME, TransactionOrigin.SETTLEMENT, "40");
        settlement.setSettlementOfId(forecast.getId());
        add(a, MONDAY, EXPENSE, TransactionOrigin.USER, "50").setPaid(false);
        add(b, SUNDAY, EXPENSE, TransactionOrigin.INVOICE_PAYMENT, "10");
        UUID operation = UUID.randomUUID();
        leg(a, b, operation, TransferDirection.OUTBOUND);
        leg(b, a, operation, TransferDirection.INBOUND);
        add(a, SUNDAY, EXPENSE, TransactionOrigin.TRANSFER_FEE, "1.03").setOperationId(operation);
        transactions.flush();

        var totals = summary.forUser(owner.getId(), MONDAY, SUNDAY).orElseThrow();
        assertThat(totals.inflows()).isEqualByComparingTo("40");
        assertThat(totals.outflows()).isEqualByComparingTo("11.03");
    }

    @Test
    void reversalsChangeDirectionAndCashAmountOverridesFaceValue() {
        Account a = account(user());
        Transaction expense = add(a, MONDAY, EXPENSE, TransactionOrigin.USER, "12.07");
        expense.markReversed();
        add(a, SUNDAY, EXPENSE, TransactionOrigin.REVERSAL, "12.07").setReversalOfId(expense.getId());
        add(a, MONDAY, INCOME, TransactionOrigin.INVESTMENT_SELL, "100").setCashAmount(new BigDecimal("98.39"));
        transactions.flush();

        var totals = summary.forUser(a.getUser().getId(), MONDAY, SUNDAY).orElseThrow();
        assertThat(totals.inflows()).isEqualByComparingTo("110.46");
        assertThat(totals.outflows()).isEqualByComparingTo("12.07");
    }

    @Test
    void distinguishesKnownZeroFromIncompleteOrUnknownData() {
        User owner = user();
        Account a = account(owner);
        accounts.flush();
        assertThat(summary.forUser(owner.getId(), MONDAY, SUNDAY)).contains(
                new WeeklyCashSummary.Totals(BigDecimal.ZERO, BigDecimal.ZERO));
        assertThat(summary.forUser(owner.getId(), MONDAY.minusDays(7), MONDAY)).isEmpty();
        assertThat(summary.forUser(UUID.randomUUID(), MONDAY, SUNDAY)).isEmpty();
        add(a, MONDAY, INCOME, TransactionOrigin.USER, "5");
        add(a, SUNDAY, EXPENSE, TransactionOrigin.UNKNOWN, "2");
        transactions.flush();
        assertThat(summary.forUser(owner.getId(), MONDAY, SUNDAY)).isEmpty();
    }

    @Test
    void rejectsInvertedPeriod() {
        assertThatIllegalArgumentException().isThrownBy(() -> summary.forUser(UUID.randomUUID(), SUNDAY, MONDAY));
    }

    @Test
    void countsOnlyThisWeeksSettlementAndReversalEvenAfterArchival() {
        User owner = user();
        Account source = account(owner);
        var forecast = add(source, MONDAY, INCOME, TransactionOrigin.USER, "90.00");
        forecast.setPaid(false);
        forecast.markForecastSettlement(new BigDecimal("23.45"));
        add(source, SUNDAY, INCOME, TransactionOrigin.SETTLEMENT, "23.45").setSettlementOfId(forecast.getId());
        var cancelled = add(source, MONDAY, EXPENSE, TransactionOrigin.USER, "12.00");
        cancelled.setPaid(false);
        cancelled.cancelForecast();
        var previous = add(source, MONDAY.minusDays(1), INCOME, TransactionOrigin.USER, "8.90");
        previous.markReversed();
        add(source, MONDAY, INCOME, TransactionOrigin.REVERSAL, "8.90").setReversalOfId(previous.getId());
        source.setArchived(true);
        transactions.flush();
        var totals = summary.forUser(owner.getId(), MONDAY, SUNDAY).orElseThrow();
        assertThat(totals.inflows()).isEqualByComparingTo("23.45");
        assertThat(totals.outflows()).isEqualByComparingTo("8.90");
    }

    @Test
    void suppressesKnownSubtotalIfAnotherSourceStartsMidweek() {
        User owner = user();
        add(account(owner), MONDAY, INCOME, TransactionOrigin.USER, "125.67");
        var later = account(owner);
        LocalDate opening = MONDAY.plusDays(2);
        later.open(BigDecimal.ZERO, opening, opening.atStartOfDay().toInstant(ZoneOffset.UTC),
                OpeningBalanceOrigin.USER_PROVIDED);
        transactions.flush();
        assertThat(summary.forUser(owner.getId(), MONDAY, SUNDAY)).isEmpty();
    }

    @Test
    void suppressesOutOfRangeInflowsEvenWithANetBalanceInRange() {
        Account source = account(user());
        add(source, MONDAY, INCOME, TransactionOrigin.USER, "999999999999.99");
        add(source, MONDAY, EXPENSE, TransactionOrigin.USER, "10.00");
        transactions.flush();
        assertThat(summary.forUser(source.getUser().getId(), MONDAY, SUNDAY).orElseThrow().inflows())
                .isEqualByComparingTo("999999999999.99");
        add(source, SUNDAY, INCOME, TransactionOrigin.USER, "0.01");
        transactions.flush();
        assertThat(summary.forUser(source.getUser().getId(), MONDAY, SUNDAY)).isEmpty();
    }

    private User user() {
        User user = new User();
        user.setEmail(UUID.randomUUID() + "@example.invalid");
        user.setNome("Resumo semanal");
        user.setSenha("synthetic");
        return users.save(user);
    }

    private Account account(User owner) {
        Account account = new Account();
        account.setName(UUID.randomUUID().toString());
        account.setUser(owner);
        account.setType(AccountType.CHECKING);
        account.open(BigDecimal.ZERO, MONDAY, MONDAY.atStartOfDay().toInstant(ZoneOffset.UTC),
                OpeningBalanceOrigin.USER_PROVIDED);
        return accounts.save(account);
    }

    private void leg(Account source, Account other, UUID operation, TransferDirection direction) {
        Transaction leg = add(source, MONDAY, TRANSFER, TransactionOrigin.TRANSFER, "20");
        leg.setCounterpartyAccountId(other.getId());
        leg.setOperationId(operation);
        leg.setTransferDirection(direction);
    }

    private Transaction add(Account account, LocalDate day, TransactionType type,
                            TransactionOrigin origin, String amount) {
        Transaction row = new Transaction();
        row.setUser(account.getUser());
        row.setAccount(account);
        row.setDescription("Resumo semanal");
        row.setType(type);
        row.setAmount(new BigDecimal(amount));
        row.setDate(day);
        row.setOrigin(origin);
        row.setCreatedAt(day.atTime(12, 0));
        row.setPaid(true);
        return transactions.save(row);
    }
}
