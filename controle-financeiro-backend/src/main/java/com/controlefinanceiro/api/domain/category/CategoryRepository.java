package com.controlefinanceiro.api.domain.category;

import com.controlefinanceiro.api.domain.category.dto.CategoryResponseDTO;
import com.controlefinanceiro.api.domain.transaction.TransactionType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CategoryRepository extends JpaRepository<Category, UUID> {
    @Query(value = """
            select exists(select 1 from card_transactions where category_id = :categoryId)
                or exists(select 1 from card_refunds where category_id = :categoryId)
            """, nativeQuery = true)
    boolean hasCardHistory(@Param("categoryId") UUID categoryId);

    Optional<Category> findByIdAndUserId(UUID id, UUID userId);
    List<Category> findAllByUserId(UUID userId);
    List<Category> findByType(TransactionType type);
    List<CategoryResponseDTO> findAllByUserIdAndType(UUID userId, TransactionType type);
    Optional<Category> findByUserIdAndName(UUID userId, String name);
}
