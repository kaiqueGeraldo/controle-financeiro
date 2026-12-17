package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.account.AccountType;
import com.controlefinanceiro.api.domain.account.dto.CreateAccountDTO;
import com.controlefinanceiro.api.domain.category.Category;
import com.controlefinanceiro.api.domain.category.CategoryRepository;
import com.controlefinanceiro.api.domain.transaction.TransactionType;
import com.controlefinanceiro.api.domain.transaction.dto.CreateTransactionDTO;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.infra.security.TokenService;
import com.controlefinanceiro.api.support.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@AutoConfigureMockMvc
class TransactionCreateReferenceIntegrationTest extends PostgresIntegrationTest {
    @Autowired AccountService accounts;
    @Autowired CategoryRepository categories;
    @Autowired UserRepository users;
    @Autowired TokenService tokens;
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate sql;
    @Autowired JsonMapper json;
    @Autowired Clock clock;

    @Test
    void missingAndForeignReferencesHaveIdenticalResponsesAndNoFinancialEffects() throws Exception {
        var owner = user();
        var other = user();
        var source = account(owner);
        var foreign = account(other);
        var category = new Category();
        category.setUser(other);
        category.setType(TransactionType.INCOME);
        category.setName("Outra");
        var foreignCategory = categories.save(category).getId();
        var auth = "Bearer " + tokens.generateToken(owner);
        var key = UUID.randomUUID();
        var balances = sql.queryForList("select * from accounts where id in (?,?) order by id", source, foreign);

        for (var id : List.of(UUID.randomUUID(), foreign)) {
            rejected(create(auth, id, null, null, key));
            rejected(create(auth, source, null, id, key));
            rejected(create(auth, id, null, source, key));
        }
        rejected(create(auth, source, foreignCategory, null, key));
        rejected(create(auth, source, UUID.randomUUID(), null, key));
        create(auth, foreign, null, null, null).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").doesNotHaveJsonPath());
        mvc.perform(get("/financial-intents/{id}", key).header("Authorization", auth))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").doesNotHaveJsonPath());
        assertThat(sql.queryForList("select * from financial_intent_receipts where id=?", key)).isEmpty();
        assertThat(sql.queryForList("select * from transactions where user_id in (?,?)", owner.getId(), other.getId())).isEmpty();
        assertThat(sql.queryForList("select * from accounts where id in (?,?) order by id", source, foreign)).isEqualTo(balances);
    }

    @Test
    void replayAndConflictPrecedeReferenceValidation() throws Exception {
        var owner = user();
        var source = account(owner);
        var auth = "Bearer " + tokens.generateToken(owner);
        var key = UUID.randomUUID();
        var result = create(auth, source, null, null, key).andExpect(status().isOk()).andReturn().getResponse();
        mvc.perform(delete("/accounts/{id}", source).header("Authorization", auth)).andExpect(status().isNoContent());
        create(auth, source, null, null, key).andExpect(status().isOk()).andExpect(content().bytes(result.getContentAsByteArray()));
        create(auth, UUID.randomUUID(), null, null, key).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").doesNotHaveJsonPath());
        assertThat(sql.queryForList("select * from transactions where account_id=?", source)).hasSize(1);
    }

    private void rejected(ResultActions result) throws Exception {
        result.andExpect(status().isNotFound()).andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.path").value("/transactions"))
                .andExpect(jsonPath("$.message").value("Conta ou categoria não encontrada."))
                .andExpect(jsonPath("$.fields").isEmpty())
                .andExpect(jsonPath("$.code").value("TRANSACTION_CREATE_REFERENCE_NOT_FOUND"));
    }

    private ResultActions create(String auth, UUID source, UUID category, UUID destination, UUID key) throws Exception {
        var type = destination == null ? TransactionType.INCOME : TransactionType.TRANSFER;
        var data = new CreateTransactionDTO("Entrada", BigDecimal.ONE, LocalDate.now(clock), null,
                type, source, category, true, destination, null, key);
        return mvc.perform(post("/transactions").header("Authorization", auth)
                .contentType("application/json").content(json.writeValueAsBytes(data)));
    }

    private UUID account(User owner) {
        return accounts.create(new CreateAccountDTO("Conta", AccountType.CHECKING, BigDecimal.TEN, "#112233"), owner).id();
    }

    private User user() {
        var user = new User();
        user.setNome("Teste");
        user.setEmail(UUID.randomUUID() + "@example.invalid");
        user.setSenha("synthetic");
        return users.save(user);
    }
}
