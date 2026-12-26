package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.card.CardPaymentRepository;
import com.controlefinanceiro.api.domain.card.CardTransactionRepository;
import com.controlefinanceiro.api.domain.card.Invoice;

import java.math.BigDecimal;

final class InvoiceSettlement {
    private InvoiceSettlement() {}

    // A zero balance alone also describes an empty cycle with no activity.
    static boolean isSettled(Invoice invoice, BigDecimal remaining, CardTransactionRepository transactions,
                             CardPaymentRepository payments) {
        return remaining.signum() == 0
                && (transactions.sumAmountByInvoiceId(invoice.getId()).signum() > 0
                    || payments.existsByInvoiceId(invoice.getId()));
    }
}
