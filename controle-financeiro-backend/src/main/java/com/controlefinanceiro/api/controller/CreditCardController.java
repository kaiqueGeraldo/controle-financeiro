package com.controlefinanceiro.api.controller;

import com.controlefinanceiro.api.domain.card.CardTransaction;
import com.controlefinanceiro.api.domain.card.dto.*;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.service.CreditCardService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Max;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@Slf4j
@RestController
@RequestMapping("/cards")
public class CreditCardController {

    @Autowired
    private CreditCardService service;

    @GetMapping
    public ResponseEntity<List<CardSummaryDTO>> listAll(@AuthenticationPrincipal User user) {
        return ResponseEntity.ok(service.listAllWithSummary(user));
    }

    @PostMapping
    public ResponseEntity<CreditCardResponseDTO> create(@RequestBody @Valid CreateCardDTO data, @AuthenticationPrincipal User user) {
        log.info("API: Criar cartão.");
        return ResponseEntity.ok(service.createCard(data, user));
    }

    @PatchMapping("/{id}/archive")
    public ResponseEntity<Void> archive(@PathVariable UUID id, @RequestBody @Valid ArchiveCardDTO data,
                                        @AuthenticationPrincipal User user) {
        service.setArchived(id, data.archived(), user);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable UUID id, @AuthenticationPrincipal User user) {
        log.warn("API: Excluir cartão.");
        service.deleteCard(id, user);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/transaction")
    public ResponseEntity<Void> createTransaction(@RequestBody @Valid CreateCardTransactionDTO data,
                                                  @AuthenticationPrincipal User user) {
        log.info("API: Registrar compra no cartão.");
        service.createTransaction(data, user);
        return ResponseEntity.ok().build();
    }

    @PutMapping("/{id}")
    public ResponseEntity<CreditCardResponseDTO> update(
            @PathVariable UUID id,
            @RequestBody @Valid UpdateCardDTO data,
            @AuthenticationPrincipal User user) {
        log.info("API: Atualizar cartão.");
        return ResponseEntity.ok(service.update(id, data, user));
    }

    @GetMapping("/{id}/invoice")
    public ResponseEntity<InvoiceDetailsDTO> getInvoice(
            @PathVariable UUID id,
            @RequestParam @Min(1) @Max(12) Integer month,
            @RequestParam @Min(1) @Max(9999) Integer year,
            @AuthenticationPrincipal User user) {
        log.debug("API: Consultar fatura.");
        return ResponseEntity.ok(service.getInvoiceDetails(id, month, year, user));
    }

    @PostMapping("/{id}/pay")
    public ResponseEntity<com.controlefinanceiro.api.domain.card.dto.PaymentReceiptDTO> payInvoice(
            @PathVariable UUID id,
            @RequestBody @Valid PayInvoiceDTO data,
            @AuthenticationPrincipal User user) {

        log.info("API: Pagar fatura.");
        return ResponseEntity.ok(service.payInvoice(id, data, user));
    }

    @GetMapping("/{id}/payments/{operationId}")
    public ResponseEntity<com.controlefinanceiro.api.domain.card.dto.PaymentReceiptDTO> paymentReceipt(
            @PathVariable UUID id,@PathVariable UUID operationId,@AuthenticationPrincipal User user) {
        return ResponseEntity.ok(service.paymentReceipt(id,operationId,user));
    }

    @PatchMapping("/transaction/{id}")
    public ResponseEntity<CardTransactionDTO> updateTransaction(
            @PathVariable UUID id,
            @RequestBody @Valid UpdateCardTransactionDTO data,
            @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(service.updateTransaction(id, data, user));
    }

    @DeleteMapping("/transaction/{id}")
    public ResponseEntity<Void> deleteTransaction(@PathVariable UUID id, @AuthenticationPrincipal User user) {
        service.deleteTransaction(id, user);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/reorder")
    public ResponseEntity<Void> reorder(
            @RequestBody List<UUID> orderedIds,
            @AuthenticationPrincipal User user) {
        service.reorder(orderedIds, user);
        return ResponseEntity.noContent().build();
    }
}
