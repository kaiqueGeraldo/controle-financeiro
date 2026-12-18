package com.controlefinanceiro.api.controller;

import com.controlefinanceiro.api.domain.goal.dto.*;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.service.GoalService;
import jakarta.validation.Valid;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@Slf4j
@RestController
@RequestMapping("/goals")
public class GoalController {

    @Autowired
    private GoalService service;

    @GetMapping
    public ResponseEntity<List<GoalResponseDTO>> listAll(@AuthenticationPrincipal User user) {
        return ResponseEntity.ok(service.listAll(user));
    }

    @PostMapping
    public ResponseEntity<GoalResponseDTO> create(@RequestBody @Valid CreateGoalDTO data, @AuthenticationPrincipal User user) {
        log.info("API: Criar meta.");
        return ResponseEntity.ok(service.create(data, user));
    }

    @PostMapping("/{id}/deposit")
    public ResponseEntity<Void> deposit(
            @PathVariable UUID id,
            @RequestBody @Valid GoalDepositDTO data,
            @AuthenticationPrincipal User user) {

        log.info("API: Registrar aporte em meta.");
        service.addValue(id, data, user);
        return ResponseEntity.ok().build();
    }

    @GetMapping("/{id}/history")
    public ResponseEntity<List<GoalHistoryResponseDTO>> listHistory(
            @PathVariable UUID id,
            @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(service.listHistory(id, user).stream().map(GoalHistoryResponseDTO::new).toList());
    }

    @PutMapping("/{id}")
    public ResponseEntity<GoalResponseDTO> update(@PathVariable UUID id, @RequestBody UpdateGoalDTO data, @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(service.update(id, data, user));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(
            @PathVariable UUID id,
            @RequestParam(required = false) UUID targetAccountId,
            @AuthenticationPrincipal User user) {

        log.warn("API: Excluir meta.");
        service.delete(id, targetAccountId, user);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/history/{historyId}")
    public ResponseEntity<Void> deleteHistory(
            @PathVariable UUID historyId,
            @RequestParam(required = false) UUID targetAccountId,
            @AuthenticationPrincipal User user) {

        log.warn("API: Excluir aporte.");
        service.deleteHistory(historyId, targetAccountId, user);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/items")
    public ResponseEntity<GoalItemResponseDTO> addItem(
            @PathVariable UUID id,
            @RequestBody @Valid CreateGoalItemDTO data,
            @AuthenticationPrincipal User user) {
        log.warn("API: Criar item de meta.");
        return ResponseEntity.ok(service.addItem(id, data, user));
    }

    @PatchMapping("/items/{itemId}/purchase")
    public ResponseEntity<GoalItemResponseDTO> purchaseItem(
            @PathVariable UUID itemId,
            @RequestBody @Valid PurchaseGoalItemDTO data,
            @AuthenticationPrincipal User user) {
        log.warn("API: Atualizar item de meta.");
        return ResponseEntity.ok(service.purchaseItem(itemId, data, user));
    }

    @DeleteMapping("/items/{itemId}")
    public ResponseEntity<Void> deleteItem(
            @PathVariable UUID itemId,
            @AuthenticationPrincipal User user) {
        service.deleteItem(itemId, user);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/purchases")
    public ResponseEntity<List<GoalPurchaseResponseDTO>> purchases(@AuthenticationPrincipal User user) {
        return ResponseEntity.ok(service.listPurchases(user));
    }

    @GetMapping("/{id}/allocations")
    public ResponseEntity<List<GoalAllocationResponseDTO>> allocations(
            @PathVariable UUID id, @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(service.listAllocations(id, user));
    }

    @PutMapping("/{id}/allocations")
    public ResponseEntity<Void> setAllocation(@PathVariable UUID id,
            @RequestBody @Valid SetGoalAllocationDTO data, @AuthenticationPrincipal User user) {
        service.setAllocation(id, data, user);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/allocations/move")
    public ResponseEntity<Void> moveAllocation(@PathVariable UUID id,
            @RequestBody @Valid MoveGoalAllocationDTO data, @AuthenticationPrincipal User user) {
        service.moveAllocation(id, data, user);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/items/{itemId}/refund")
    public ResponseEntity<Void> refundItem(@PathVariable UUID itemId, @AuthenticationPrincipal User user) {
        service.refundItem(itemId, user);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/{id}/items/reorder")
    public ResponseEntity<Void> reorderItems(
            @PathVariable UUID id,
            @RequestBody java.util.List<UUID> orderedIds,
            @AuthenticationPrincipal User user) {
        service.reorderItems(id, orderedIds, user);
        return ResponseEntity.noContent().build();
    }
}
