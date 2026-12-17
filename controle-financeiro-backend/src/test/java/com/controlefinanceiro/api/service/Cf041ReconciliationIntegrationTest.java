package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.account.*;
import com.controlefinanceiro.api.domain.card.CreditCard;
import com.controlefinanceiro.api.domain.card.CreditCardRepository;
import com.controlefinanceiro.api.domain.card.dto.CreateCardTransactionDTO;
import com.controlefinanceiro.api.domain.card.dto.PayInvoiceDTO;
import com.controlefinanceiro.api.domain.category.Category;
import com.controlefinanceiro.api.domain.category.CategoryRepository;
import com.controlefinanceiro.api.domain.planning.PlanItemStatus;
import com.controlefinanceiro.api.domain.planning.dto.CreatePlanItemDTO;
import com.controlefinanceiro.api.domain.planning.dto.PlanItemDTO;
import com.controlefinanceiro.api.domain.transaction.TransactionType;
import com.controlefinanceiro.api.domain.transaction.dto.CreateTransactionDTO;
import com.controlefinanceiro.api.domain.transaction.dto.SettleTransactionDTO;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.service.exception.BusinessRuleException;
import com.controlefinanceiro.api.service.exception.ResourceNotFoundException;
import com.controlefinanceiro.api.support.PostgresIntegrationTest;
import jakarta.persistence.EntityManager;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Transactional
@AutoConfigureMockMvc
@Import(Cf021ReportingIntegrationTest.FixedClock.class)
class Cf041ReconciliationIntegrationTest extends PostgresIntegrationTest {
    @Autowired UserRepository users;
    @Autowired AccountRepository accounts;
    @Autowired CreditCardRepository cards;
    @Autowired CategoryRepository categories;
    @Autowired PlanningService planning;
    @Autowired AccountService accountService;
    @Autowired CreditCardService cardService;
    @Autowired TransactionService ledger;
    @Autowired DashboardService dashboard;
    @Autowired AnnualSummaryService annual;
    @Autowired EntityManager em;
    @Autowired Clock clock;
    private static final LocalDate PURCHASE = LocalDate.of(2026, 9, 19);
    private static final LocalDate DAY = LocalDate.of(2026, 9, 28);
    private User owner;
    private UUID source;
    private UUID cardId;

    @BeforeEach
    void prepare() {
        owner = user();
        source = account("A", "1000.00");
        CreditCard card = new CreditCard();
        card.setUser(owner);
        card.setName("CF041");
        card.setLimit(new BigDecimal("1000.00"));
        card.setClosingDay(20);
        card.setDueDay(28);
        card.setReportingKnownFrom(PURCHASE);
        cardId = cards.save(card).getId();
        Category category = new Category();
        category.setUser(owner);
        category.setName("Compras CF041");
        category.setType(TransactionType.EXPENSE);
        cardService.createTransaction(new CreateCardTransactionDTO("Compra", new BigDecimal("100.00"),
                PURCHASE, "12:34:56", categories.save(category).getId(), cardId, 3), owner);
        reload();
    }

    @Test
    void partialSettlementAndPaymentDoNotDoubleCountConsumptionAcrossMonths() throws Exception {
        UUID target = account("B", "0.00");
        ledger.create(new CreateTransactionDTO("Entrada", new BigDecimal("120.10"), DAY, "09:00",
                TransactionType.INCOME, source, null, true), owner);
        var forecast = ledger.create(new CreateTransactionDTO("Previsão", new BigDecimal("60.00"),
                DAY, "10:00", TransactionType.EXPENSE, source, null, false), owner);
        ledger.settle(forecast.id(), new SettleTransactionDTO(new BigDecimal("20.01"), DAY, "10:01"), owner);
        ledger.create(new CreateTransactionDTO("Entre contas", new BigDecimal("200.00"), DAY, "11:00",
                TransactionType.TRANSFER, source, null, true, target, new BigDecimal("1.02")), owner);
        assertThat(cardService.listAllWithSummary(owner).getFirst().availableLimit()).isEqualByComparingTo("900.00");
        assertThat(plan(9).amount()).isEqualByComparingTo("33.33");
        var payment = payment();
        cardService.payInvoice(cardId, payment, owner);
        cardService.payInvoice(cardId, payment, owner);
        accountService.delete(target, owner);
        reload();

        assertThat(accounts.findById(source).orElseThrow().getBalance()).isEqualByComparingTo("865.74");
        var archived = accounts.findById(target).orElseThrow();
        assertThat(archived.isArchived()).isTrue();
        assertThat(archived.getBalance()).isEqualByComparingTo("200.00");
        var summary = cardService.listAllWithSummary(owner).getFirst();
        assertThat(summary.availableLimit()).isEqualByComparingTo("933.33");
        assertThat(summary.committedLimit()).isEqualByComparingTo("66.67");
        assertThat(cardService.getInvoiceDetails(cardId, 9, 2026, owner).payments()).hasSize(1);
        assertThat(plan(9).amount()).isEqualByComparingTo("0.00");
        assertThat(plan(9).status()).isEqualTo(PlanItemStatus.PAID);
        assertThat(plan(10).amount()).isEqualByComparingTo("33.33");
        assertThat(plan(11).amount()).isEqualByComparingTo("33.34");

        // 120.10 - 20.01 - 1.02 - 33.33 in cash. The paired transfer cancels.
        var cash = ledger.getCashSummary(owner, 9, 2026, null, null);
        assertThat(cash.coverage().state()).isEqualTo("PARTIAL");
        assertThat(cash.balance()).isNull();
        assertThat(cash.observed().entries()).isEqualByComparingTo("120.10");
        assertThat(cash.observed().exits()).isEqualByComparingTo("54.36");
        assertThat(cash.observed().balance()).isEqualByComparingTo("65.74");
        assertThat(ledger.getCashSummary(owner, 9, 2026, null, source).observed().balance())
                .isEqualByComparingTo("-134.26");
        assertThat(ledger.getCashSummary(owner, 9, 2026, TransactionType.TRANSFER, target).observed().balance())
                .isEqualByComparingTo("200.00");
        var october = ledger.getCashSummary(owner, 10, 2026, null, null);
        assertThat(october.balance()).isNull();
        assertThat(october.observed().balance()).isZero();

        // Full purchase recognized on September 19, independent of invoice competencies.
        var month = dashboard.getMonthlyFlow(owner, 9, 2026).observed();
        assertThat(month.expense()).isEqualByComparingTo("121.03");
        assertThat(month.balance()).isEqualByComparingTo("-0.93");
        assertThat(dashboard.getMonthlyFlow(owner, 10, 2026).observed().expense()).isZero();
        var year = annual.getSummary(owner, 2026);
        assertThat(year.balance().observed().expense()).isEqualByComparingTo("121.03");
        assertThat(year.creditCard().observed().totalSpent()).isEqualByComparingTo("100.00");
        try (var book = new XSSFWorkbook(new ByteArrayInputStream(ledger.exportToExcel(owner, 9, 2026, null, null)))) {
            var sheet = book.getSheet("Dados completos");
            assertThat(sheet.getRow(3).getCell(2).getStringCellValue()).isEqualTo("121.03");
            assertThat(sheet.getRow(4).getCell(2).getStringCellValue()).isEqualTo("-0.93");
            var effects = new ArrayList<String>();
            for (int i = 8; i <= sheet.getLastRowNum(); i++) {
                var row = sheet.getRow(i);
                effects.add(row.getCell(8).getStringCellValue() + ":" +
                        BigDecimal.valueOf(row.getCell(12).getNumericCellValue()).setScale(2));
            }
            assertThat(effects).containsExactlyInAnyOrder("USER:120.10", "USER:0.00", "SETTLEMENT:-20.01",
                    "TRANSFER:-200.00", "TRANSFER:200.00", "TRANSFER_FEE:-1.02", "INVOICE_PAYMENT:-33.33");
            var purchases = book.getSheet("Cartões");
            assertThat(purchases.getLastRowNum()).isEqualTo(3);
            for (int i = 1; i <= 3; i++) {
                assertThat(purchases.getRow(i).getCell(0).getStringCellValue()).isEqualTo("19/09/2026");
            }
        }
    }

    @Test
    void noManualSettlementOfCardPlan() {
        UUID id = plan(9).id();
        planning.updateStatus(id, PlanItemStatus.SAVED, owner);
        reload();
        assertThat(plan(9).status()).isEqualTo(PlanItemStatus.SAVED);
        planning.updateStatus(id, PlanItemStatus.PENDING, owner);
        reload();
        assertThat(plan(9).status()).isEqualTo(PlanItemStatus.PENDING);
        assertThatThrownBy(() -> planning.updateStatus(id, PlanItemStatus.PAID, owner))
                .isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void noManualReopeningOfPaidInvoice() {
        cardService.payInvoice(cardId, payment(), owner);
        reload();
        var paid = plan(9);
        assertThat(paid.status()).isEqualTo(PlanItemStatus.PAID);
        assertThatThrownBy(() -> planning.updateStatus(paid.id(), PlanItemStatus.PENDING, owner))
                .isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void ordinaryItemRetainsManualStatusAndOwnership() {
        var item = planning.createItem(new CreatePlanItemDTO("Manual", BigDecimal.ONE, DAY, null, null), owner);
        planning.updateStatus(item.id(), PlanItemStatus.PAID, owner);
        reload();
        assertThat(planning.getPlanByMonth(owner, 9, 2026).items())
                .anyMatch(row -> row.id().equals(item.id()) && row.status() == PlanItemStatus.PAID);
        User other = user();
        assertThatThrownBy(() -> planning.updateStatus(item.id(), PlanItemStatus.PENDING, other))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    private PayInvoiceDTO payment() {
        return new PayInvoiceDTO(source, new BigDecimal("33.33"), DAY, "13:20", 9, 2026,
                "Parcela 1", false, UUID.randomUUID());
    }

    private PlanItemDTO plan(int month) {
        return planning.getPlanByMonth(owner, month, 2026).items().stream()
                .filter(item -> cardId.equals(item.cardId())).findFirst().orElseThrow();
    }

    private User user() {
        User user = new User();
        user.setNome("CF041");
        user.setEmail(UUID.randomUUID() + "@example.invalid");
        user.setSenha("synthetic");
        return users.save(user);
    }

    private UUID account(String name, String balance) {
        Account account = new Account();
        account.setUser(owner);
        account.setName(name);
        account.setType(AccountType.CHECKING);
        account.open(new BigDecimal(balance), PURCHASE, clock.instant(), OpeningBalanceOrigin.USER_PROVIDED);
        return accounts.save(account).getId();
    }

    private void reload() {
        em.flush();
        em.clear();
        owner = users.findById(owner.getId()).orElseThrow();
    }
}
