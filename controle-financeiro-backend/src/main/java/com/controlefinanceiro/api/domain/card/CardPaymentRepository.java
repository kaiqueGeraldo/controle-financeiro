package com.controlefinanceiro.api.domain.card;

import org.springframework.data.jpa.repository.JpaRepository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

public interface CardPaymentRepository extends JpaRepository<CardPayment, UUID> {
    java.util.List<CardPayment> findByInvoiceIdOrderByPaymentDateDescCreatedAtDescIdAsc(UUID invoiceId);
    boolean existsByOperationId(UUID operationId);
    Optional<CardPayment> findByOperationId(UUID operationId);
    Optional<CardPayment> findByOperationIdAndInvoiceCardIdAndInvoiceCardUserId(UUID operationId,UUID cardId,UUID userId);
    boolean existsByInvoiceCardId(UUID cardId);
    boolean existsByInvoiceId(UUID invoiceId);
    boolean existsByInvoiceIdAndAccountIdAndPaymentDateAndAmountAndPrepaymentAndOperationIdIsNull(
            UUID invoiceId, UUID accountId, LocalDate paymentDate, BigDecimal amount, boolean prepayment);
}
