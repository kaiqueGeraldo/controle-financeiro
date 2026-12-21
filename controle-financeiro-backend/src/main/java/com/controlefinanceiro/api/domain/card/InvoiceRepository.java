package com.controlefinanceiro.api.domain.card;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Lock;
import jakarta.persistence.LockModeType;

import java.time.LocalDate;
import java.time.YearMonth;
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

    @Query("SELECT i FROM Invoice i WHERE i.card.id IN :cardIds AND i.status = :status")
    List<Invoice> findByCardIdsAndStatus(@Param("cardIds") List<UUID> cardIds,
                                          @Param("status") InvoiceStatus status);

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
    Optional<Invoice> firstAfterRolls(@Param("cardId") UUID cardId, @Param("year") int year,
                                      @Param("month") int month, org.springframework.data.domain.Limit limit);

    default boolean includeRolled(Invoice invoice) {
        YearMonth competence = YearMonth.of(invoice.getYear(), invoice.getMonth());
        if (competence.equals(YearMonth.of(1, 1))) return false;
        YearMonth previous = competence.minusMonths(1);
        return findByCardIdAndMonthAndYear(
                        invoice.getCard().getId(), previous.getMonthValue(), previous.getYear())
                .filter(prior -> prior.getStatus() == InvoiceStatus.ROLLED).isPresent();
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
