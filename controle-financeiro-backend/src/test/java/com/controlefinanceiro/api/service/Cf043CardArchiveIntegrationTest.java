package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.account.*;
import com.controlefinanceiro.api.domain.card.CreditCard;
import com.controlefinanceiro.api.domain.card.CreditCardRepository;
import com.controlefinanceiro.api.domain.card.dto.*;
import com.controlefinanceiro.api.domain.category.Category;
import com.controlefinanceiro.api.domain.category.CategoryRepository;
import com.controlefinanceiro.api.domain.planning.*;
import com.controlefinanceiro.api.domain.transaction.TransactionType;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.infra.security.TokenService;
import com.controlefinanceiro.api.service.exception.BusinessRuleException;
import com.controlefinanceiro.api.support.PostgresIntegrationTest;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@Transactional
@AutoConfigureMockMvc
@Import(Cf021ReportingIntegrationTest.FixedClock.class)
class Cf043CardArchiveIntegrationTest extends PostgresIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired TokenService tokens;
    @Autowired UserRepository users;
    @Autowired AccountRepository accounts;
    @Autowired CreditCardRepository cards;
    @Autowired CategoryRepository categories;
    @Autowired PlanningService planning;
    @Autowired CreditCardService service;
    @Autowired EntityManager em;
    @Autowired Clock clock;
    private static final LocalDate DAY = LocalDate.of(2026, 9, 19);
    private User owner;
    private UUID card;
    private UUID category;

    @BeforeEach
    void prepare() {
        owner = user();
        card = service.createCard(new CreateCardDTO("Cartão sintético", "0000", new BigDecimal("1000"),
                20, 28, "Visa", null), owner).id();
        Category purchase = new Category();
        purchase.setUser(owner);
        purchase.setName("Compras CF043");
        purchase.setType(TransactionType.EXPENSE);
        category = categories.save(purchase).getId();
        reload();
    }

    @Test
    void archivePreservesInstallmentsPlanningPaymentsReplayAndLimit() throws Exception {
        Account account = new Account();
        account.setUser(owner);
        account.setName("A");
        account.setType(AccountType.CHECKING);
        account.open(new BigDecimal("1000"), DAY, clock.instant(), OpeningBalanceOrigin.USER_PROVIDED);
        UUID source = accounts.save(account).getId();
        service.createTransaction(purchase(), owner);
        reload();
        archive(owner, true).andExpect(status().isNoContent());
        archive(owner, true).andExpect(status().isNoContent());
        reload();
        summary(true);
        assertThat(service.listAllWithSummary(owner).getFirst().availableLimit()).isEqualByComparingTo("900");
        assertThat(planning.getPlanByMonth(owner, 11, 2026).items().getFirst().amount()).isEqualByComparingTo("33.34");
        var payment = new PayInvoiceDTO(source, new BigDecimal("33.33"), DAY.plusDays(9), "13:20", 9, 2026,
                "Parcela 1", false, UUID.randomUUID());
        service.payInvoice(card, payment, owner);
        service.payInvoice(card, payment, owner);
        reload();
        assertThat(accounts.findById(source).orElseThrow().getBalance()).isEqualByComparingTo("966.67");
        assertThat(service.listAllWithSummary(owner).getFirst().availableLimit()).isEqualByComparingTo("933.33");
        assertThat(service.getInvoiceDetails(card, 9, 2026, owner).payments()).hasSize(1);
        assertThatThrownBy(() -> service.deleteCard(card, owner)).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void archiveBlocksNewPurchasesAndRestorationAllowsThem() throws Exception {
        summary(false);
        archive(owner, true).andExpect(status().isNoContent());
        reload();
        assertThatThrownBy(() -> service.createTransaction(purchase(), owner))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("arquivado");
        archive(owner, false).andExpect(status().isNoContent());
        reload();
        summary(false);
        service.createTransaction(purchase(), owner);
        assertThat(service.listAllWithSummary(owner).getFirst().availableLimit()).isEqualByComparingTo("900");
    }

    @Test
    void archivedCardRefusesOpeningPosition() throws Exception {
        archive(owner, true).andExpect(status().isNoContent());
        reload();
        assertThatThrownBy(() -> service.recordOpeningPosition(new CardOpeningPosition(
                card, DAY, YearMonth.from(DAY), BigDecimal.TEN, List.of()), owner))
                .isInstanceOf(BusinessRuleException.class).hasMessageContaining("arquivado");
    }

    @Test
    void foreignOwnerAndMissingStateCannotChangeArchive() throws Exception {
        archive(user(), true).andExpect(status().isNotFound());
        mvc.perform(patch("/cards/{id}/archive", card).header("Authorization", bearer(owner))
                .contentType("application/json").content("{}")).andExpect(status().isBadRequest());
        reload();
        summary(false);
    }

    @Test
    void unlinkedEmptyCardCanStillBeDeletedAfterOpeningDetails() {
        var detail = service.getInvoiceDetails(card, 9, 2026, owner);
        assertThat(detail.transactions()).isEmpty();
        reload();
        service.deleteCard(card, owner);
        reload();
        assertThat(cards.findById(card)).isEmpty();
    }

    @Test
    void linkedPlanPreventsDeletionEvenWithoutPurchaseHistory() {
        var plan = new MonthlyPlan();
        plan.setUser(owner);
        plan.setMonth(9);
        plan.setYear(2026);
        em.persist(plan);
        var item = new PlanItem();
        item.setPlan(plan);
        item.setCard(cards.findById(card).orElseThrow());
        item.setDescription("Compromisso");
        item.setStatus(PlanItemStatus.PENDING);
        item.setAmount(BigDecimal.ONE);
        em.persist(item);
        reload();
        assertThatThrownBy(() -> service.deleteCard(card, owner)).isInstanceOf(BusinessRuleException.class);
        assertThat(planning.getPlanByMonth(owner, 9, 2026).items()).hasSize(1);
    }

    @Test
    void creditPreventsDeletionEvenWithoutPurchaseHistory() {
        CreditCard withCredit = cards.findById(card).orElseThrow();
        withCredit.setCreditBalance(BigDecimal.ONE);
        reload();
        assertThatThrownBy(() -> service.deleteCard(card, owner)).isInstanceOf(BusinessRuleException.class);
    }

    private ResultActions archive(User user, boolean value) throws Exception {
        return mvc.perform(patch("/cards/{id}/archive", card).header("Authorization", bearer(user))
                .contentType("application/json").content("{\"archived\":" + value + "}"));
    }

    private void summary(boolean expected) throws Exception {
        mvc.perform(get("/cards").header("Authorization", bearer(owner))).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(card.toString()))
                .andExpect(jsonPath("$[0].archived").value(expected));
    }

    private CreateCardTransactionDTO purchase() {
        return new CreateCardTransactionDTO("Compra", new BigDecimal("100"), DAY, "12:34", category, card, 3);
    }

    private String bearer(User user) {
        return "Bearer " + tokens.generateToken(user);
    }

    private User user() {
        User user = new User();
        user.setNome("CF043");
        user.setEmail(UUID.randomUUID() + "@example.invalid");
        user.setSenha("synthetic");
        return users.save(user);
    }

    private void reload() {
        em.flush();
        em.clear();
        owner = users.findById(owner.getId()).orElseThrow();
    }
}
