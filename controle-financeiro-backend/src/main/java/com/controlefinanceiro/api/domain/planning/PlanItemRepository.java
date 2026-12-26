package com.controlefinanceiro.api.domain.planning;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PlanItemRepository extends JpaRepository<PlanItem, UUID> {
    // Serializa edições parciais do mesmo item; referências são carregadas em uma consulta.
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM PlanItem p JOIN FETCH p.plan plan WHERE p.id = :id AND plan.user.id = :userId")
    Optional<PlanItem> findOwnedForUpdate(@Param("id") UUID id, @Param("userId") UUID userId);

    boolean existsByPlanIdAndCardIsNull(UUID planId);

    boolean existsByCardId(UUID cardId);

    Optional<PlanItem> findByPlanIdAndCardId(UUID planId, UUID cardId);

    @Query("SELECT p FROM PlanItem p WHERE p.plan.user.id = :userId AND p.dueDate = :targetDate AND p.status = 'PENDING' AND p.amount > 0 ORDER BY p.orderIndex, p.id")
    List<PlanItem> findPendingByUserIdAndDate(@Param("userId") UUID userId, @Param("targetDate") java.time.LocalDate targetDate);

    List<PlanItem> findAllByCategoryId(UUID categoryId);

    @Modifying
    @Query("""
            UPDATE PlanItem p SET p.status = 'PAID', p.amount = 0
            WHERE p.card.id = :cardId AND p.plan.id IN (
                SELECT m.id FROM MonthlyPlan m WHERE m.year * 12 + m.month IN :periods
            )
            """)
    void settleRolledPlans(@Param("cardId") UUID cardId, @Param("periods") List<Integer> periods);

    @Modifying
    @Query("UPDATE PlanItem p SET p.status = 'PAID' WHERE p.card.id = :cardId AND p.plan.month = :month AND p.plan.year = :year")
    void markAsPaidByCardAndMonth(@Param("cardId") UUID cardId, @Param("month") int month, @Param("year") int year);
}
