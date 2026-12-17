package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.account.AccountRepository;
import com.controlefinanceiro.api.domain.account.AccountType;
import com.controlefinanceiro.api.domain.account.dto.CreateAccountDTO;
import com.controlefinanceiro.api.domain.transaction.TransactionType;
import com.controlefinanceiro.api.domain.transaction.dto.CreateTransactionDTO;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.infra.security.TokenService;
import com.controlefinanceiro.api.support.PostgresIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.locks.LockSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@AutoConfigureMockMvc
class Cf045AccountArchiveIntegrationTest extends PostgresIntegrationTest {
    @Autowired AccountService accounts;
    @Autowired AccountRepository repository;
    @Autowired TransactionService ledger;
    @Autowired UserRepository users;
    @Autowired TokenService tokens;
    @Autowired Clock clock;
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate sql;
    @Autowired TransactionTemplate transactions;
    private User owner;
    private UUID id;
    private String auth;

    @BeforeEach
    void prepare() {
        owner = user();
        auth = "Bearer " + tokens.generateToken(owner);
        id = accounts.create(new CreateAccountDTO("Conta sintética", AccountType.CHECKING,
                new BigDecimal("10.25"), "#112233"), owner).id();
    }

    @Test
    void archivedAccountStaysInPositionAndReactivationPreservesHistoryAndOpening() throws Exception {
        ledger.create(new CreateTransactionDTO("Entrada", new BigDecimal("1.23"), LocalDate.now(clock), null,
                TransactionType.INCOME, id, null, true), owner);
        var original = accounts.listAll(owner).getFirst();
        var rows = sql.queryForList("select * from transactions where account_id=?", id);
        assertThat(rows).hasSize(1);
        mvc.perform(delete("/accounts/{id}", id).header("Authorization", auth)).andExpect(status().isNoContent());
        mvc.perform(get("/accounts").header("Authorization", auth)).andExpect(jsonPath("$").isEmpty());
        mvc.perform(get("/accounts/position").header("Authorization", auth))
                .andExpect(jsonPath("$.accounts[0].isArchived").value(true))
                .andExpect(jsonPath("$.archivedBalance").value("11.48"));
        patchArchive(auth, "true").andExpect(status().isNoContent());
        patchArchive(auth, "false").andExpect(status().isNoContent());
        var version = repository.findById(id).orElseThrow().getVersion();
        patchArchive(auth, "false").andExpect(status().isNoContent());
        assertThat(repository.findById(id).orElseThrow().getVersion()).isEqualTo(version);
        assertThat(accounts.listAll(owner)).containsExactly(original);
        assertThat(sql.queryForList("select * from transactions where account_id=?", id)).isEqualTo(rows);
        assertThat(new BigDecimal(accounts.position(owner).archivedBalance())).isZero();
        assertThat(accounts.position(owner).totalBalance()).isEqualTo("11.48");
    }

    @Test
    void foreignOrMissingStateCannotChangeAccount() throws Exception {
        patchArchive(auth, "true").andExpect(status().isNoContent());
        var other = "Bearer " + tokens.generateToken(user());
        patchArchive(other, "false").andExpect(status().isNotFound());
        mvc.perform(get("/accounts/position").header("Authorization", other))
                .andExpect(jsonPath("$.accounts").isEmpty());
        mvc.perform(patch("/accounts/{id}/archive", id).header("Authorization", auth)
                .contentType("application/json").content("{}")).andExpect(status().isBadRequest());
        patchArchive(auth, "null").andExpect(status().isBadRequest());
        assertThat(repository.findById(id).orElseThrow().isArchived()).isTrue();
    }

    @Test
    void reactivationWaitsForArchiveCommitAndReadsLatestState() throws Exception {
        AtomicInteger waitingPid = new AtomicInteger();
        try (var pool = Executors.newSingleThreadExecutor()) {
            var pending = transactions.execute(status -> {
                accounts.delete(id, owner);
                repository.flush();
                var waiter = pool.submit(() -> transactions.execute(other -> {
                    waitingPid.set(sql.queryForObject("select pg_backend_pid()", Integer.class));
                    try {
                        return patchArchive(auth, "false").andReturn().getResponse().getStatus();
                    } catch (Exception failure) {
                        throw new IllegalStateException(failure);
                    }
                }));
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(4);
                while (System.nanoTime() < deadline && !waiter.isDone()) {
                    if (waitingPid.get() > 0 && Boolean.TRUE.equals(sql.queryForObject(
                            "select pg_backend_pid() = any(pg_blocking_pids(?))", Boolean.class, waitingPid.get()))) {
                        return waiter;
                    }
                    LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(10));
                }
                throw new AssertionError("A reativação não aguardou a transação de arquivamento");
            });
            assertThat(pending.get(10, TimeUnit.SECONDS)).isEqualTo(204);
        }
        assertThat(accounts.listAll(owner)).hasSize(1);
        assertThat(accounts.position(owner).totalBalance()).isEqualTo("10.25");
    }

    private ResultActions patchArchive(String token, String archived) throws Exception {
        return mvc.perform(patch("/accounts/{id}/archive", id).header("Authorization", token)
                .contentType("application/json").content("{\"archived\":" + archived + "}"));
    }

    private User user() {
        User user = new User();
        user.setNome("CF045");
        user.setEmail(UUID.randomUUID() + "@example.invalid");
        user.setSenha("synthetic");
        return users.save(user);
    }
}
