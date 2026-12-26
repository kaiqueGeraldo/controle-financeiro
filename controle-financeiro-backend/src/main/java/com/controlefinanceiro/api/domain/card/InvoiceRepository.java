package com.controlefinanceiro.api.domain.card;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Lock;
import jakarta.persistence.LockModeType;

import java.time.LocalDate;
import java.util.Set;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface InvoiceRepository extends JpaRepository<Invoice, UUID> {
    Optional<Invoice> findByCardIdAndMonthAndYear(UUID cardId, Integer month, Integer year);
    @Query("""
            SELECT i FROM Invoice i WHERE i.card.id = :cardId
            AND (i.year > :startYear OR (i.year = :startYear AND i.month >= :startMonth))
            AND (i.year < :endYear OR (i.year = :endYear AND i.month <= :endMonth))
            """)
    List<Invoice> findForPurchase(@Param("cardId") UUID cardId,
                                  @Param("startYear") int startYear, @Param("startMonth") int startMonth,
                                  @Param("endYear") int endYear, @Param("endMonth") int endMonth);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT i FROM Invoice i WHERE i.id = :id")
    Optional<Invoice> findByIdForUpdate(@Param("id") UUID id);
    List<Invoice> findByStatus(InvoiceStatus status);

    @Query("""
            SELECT i.card.id, i.year * 12 + i.month FROM Invoice i
            WHERE i.card.id IN :cardIds AND i.status = com.controlefinanceiro.api.domain.card.InvoiceStatus.ROLLED
            """)
    List<Object[]> rolledPeriods(@Param("cardIds") List<UUID> cardIds);

    @Query("""
            SELECT i.year * 12 + i.month FROM Invoice i
            WHERE i.card.id = :cardId AND i.status = com.controlefinanceiro.api.domain.card.InvoiceStatus.ROLLED
              AND i.year * 12 + i.month < :target
            """)
    Set<Integer> rolledBefore(@Param("cardId") UUID cardId, @Param("target") int target);

    // Keep empty intermediate invoices. Legacy adjustments also block automatic settlement.
    @Query("""
            SELECT i, COUNT(t.id) FROM Invoice i LEFT JOIN CardTransaction t ON t.invoice = i
              AND (t.amount < 0 OR t.amount > t.paidAmount + t.refundedAmount)
            WHERE i.card.id = :cardId AND i.status = com.controlefinanceiro.api.domain.card.InvoiceStatus.ROLLED
            GROUP BY i ORDER BY i.year, i.month
            """)
    List<Object[]> rolledWithUnresolvedCounts(@Param("cardId") UUID cardId);

    // A missing month breaks the chain just like an existing non-rolled invoice.
    static int chainStart(int target, Set<Integer> rolled) {
        while (rolled.contains(target - 1)) target--;
        return target;
    }

    default int chainStart(Invoice invoice) {
        int target = invoice.getYear() * 12 + invoice.getMonth();
        return chainStart(target, rolledBefore(invoice.getCard().getId(), target));
    }

    @Query("""
            SELECT i FROM Invoice i JOIN FETCH i.card c JOIN FETCH c.user
            WHERE i.status = com.controlefinanceiro.api.domain.card.InvoiceStatus.OPEN
              AND i.closingDate <= :today
            ORDER BY i.closingDate, i.id
            """)
    List<Invoice> findForClosing(@Param("today") LocalDate today);

    @Query("""
            SELECT i FROM Invoice i
            WHERE i.card.id = :cardId
              AND (i.year > :year OR (i.year = :year AND i.month > :month))
              AND i.status <> com.controlefinanceiro.api.domain.card.InvoiceStatus.ROLLED
            ORDER BY i.year, i.month
            """)
    Optional<Invoice> firstNonRolledAfter(@Param("cardId") UUID cardId, @Param("year") int year,
                                      @Param("month") int month, org.springframework.data.domain.Limit limit);

    default Optional<Invoice> firstAfterRolls(UUID cardId, int year, int month) {
        return firstNonRolledAfter(cardId, year, month, org.springframework.data.domain.Limit.of(1))
                .filter(target -> chainStart(target) <= year * 12 + month);
    }

    @Query("SELECT i FROM Invoice i WHERE i.card.id IN :cardIds AND ((i.year = :currentYear AND i.month = :currentMonth) OR (i.year = :nextYear AND i.month = :nextMonth))")
    List<Invoice> findRecentInvoicesForCards(
            @Param("cardIds") List<UUID> cardIds,
            @Param("currentMonth") Integer currentMonth,
            @Param("currentYear") Integer currentYear,
            @Param("nextMonth") Integer nextMonth,
            @Param("nextYear") Integer nextYear
    );
}
