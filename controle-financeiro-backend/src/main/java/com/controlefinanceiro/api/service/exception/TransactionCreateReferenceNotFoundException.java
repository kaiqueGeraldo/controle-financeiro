package com.controlefinanceiro.api.service.exception;

/** Only for a keyed creation after replay and before any ledger mutation. */
public final class TransactionCreateReferenceNotFoundException extends ResourceNotFoundException {
    public TransactionCreateReferenceNotFoundException() {
        super("Conta ou categoria não encontrada.");
    }
}
