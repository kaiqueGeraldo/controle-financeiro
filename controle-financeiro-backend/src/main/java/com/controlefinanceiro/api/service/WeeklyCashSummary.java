package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

/**
 * Caixa consolidado do titular autorizado, com a mesma cobertura do extrato.
 * O dia do lançamento realizado (inclusive baixa ou estorno) determina o período.
 * As pernas de transferência ficam de fora, mas a taxa é uma saída de caixa.
 * Ausência de cobertura integral impede o envio, mesmo havendo subtotais.
 */
@Service
public class WeeklyCashSummary {
    private final UserRepository users;
    private final TransactionService transactions;

    public WeeklyCashSummary(UserRepository users, TransactionService transactions) {
        this.users = users;
        this.transactions = transactions;
    }

    public record Totals(BigDecimal inflows, BigDecimal outflows) {}

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Optional<Totals> forUser(UUID owner, LocalDate startInclusive, LocalDate endInclusive) {
        if (startInclusive.isAfter(endInclusive)) {
            throw new IllegalArgumentException("Período de caixa inválido.");
        }
        return users.findById(owner)
                .map(user -> transactions.cashForPeriod(user, startInclusive, endInclusive, null, null))
                .filter(cash -> cash.coverage().complete() && cash.entries() != null && cash.exits() != null)
                .map(cash -> new Totals(cash.entries(), cash.exits()));
    }
}
