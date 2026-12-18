package com.controlefinanceiro.api.domain.planning;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;

public interface MonthlyPlanRepository extends JpaRepository<MonthlyPlan, UUID> {
    Optional<MonthlyPlan> findByUserIdAndMonthAndYear(UUID userId, Integer month, Integer year);

    // Chamado dentro da transação do escritor. Se a fatura e o planejamento criarem
    // o mesmo mês, o índice único decide a primeira inserção sem substituir a renda.
    default MonthlyPlan getOrCreate(UUID userId, int month, int year, BigDecimal initialIncome) {
        return findByUserIdAndMonthAndYear(userId, month, year).orElseGet(() -> {
            insertIfAbsent(UUID.randomUUID(), userId, month, year, initialIncome);
            return findByUserIdAndMonthAndYear(userId, month, year).orElseThrow();
        });
    }

    @Modifying
    @Query(value = """
            INSERT INTO monthly_plans (id, user_id, month, year, income_forecast)
            VALUES (:id, :userId, :month, :year, :income)
            ON CONFLICT (user_id, month, year) DO NOTHING
            """, nativeQuery = true)
    void insertIfAbsent(@Param("id") UUID id, @Param("userId") UUID userId,
                        @Param("month") int month, @Param("year") int year, @Param("income") BigDecimal income);

    @Query("SELECT DISTINCT m FROM MonthlyPlan m LEFT JOIN FETCH m.items i LEFT JOIN FETCH i.category LEFT JOIN FETCH i.card WHERE m.user.id = :userId AND m.month = :month AND m.year = :year")
    Optional<MonthlyPlan> findByUserIdAndMonthAndYearWithDetails(@Param("userId") UUID userId, @Param("month") Integer month, @Param("year") Integer year);
}