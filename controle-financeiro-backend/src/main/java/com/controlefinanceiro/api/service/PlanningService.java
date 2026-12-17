package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.category.Category;
import com.controlefinanceiro.api.domain.category.CategoryRepository;
import com.controlefinanceiro.api.domain.planning.*;
import com.controlefinanceiro.api.domain.planning.dto.CreatePlanItemDTO;
import com.controlefinanceiro.api.domain.planning.dto.MonthlyPlanDTO;
import com.controlefinanceiro.api.domain.planning.dto.PlanItemDTO;
import com.controlefinanceiro.api.domain.planning.dto.UpdateIncomeDTO;
import com.controlefinanceiro.api.domain.planning.dto.UpdatePlanItemDTO;
import com.controlefinanceiro.api.service.exception.InvalidFieldException;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.service.exception.BusinessRuleException;
import com.controlefinanceiro.api.service.exception.ResourceNotFoundException;
import jakarta.persistence.EntityManager;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Slf4j
@Service
public class PlanningService {

    @Autowired private OwnedResourceOrder ownedOrder;
    @Autowired private EntityManager entityManager;

    @Autowired
    private MonthlyPlanRepository planRepository;
    @Autowired
    private PlanItemRepository itemRepository;
    @Autowired
    private CategoryRepository categoryRepository;

    private static final Pattern INSTALLMENT_PATTERN = Pattern.compile("^(.*?)(\\()?(\\d+)/(\\d+)(\\))?$");

    @Transactional
    public PlanItemDTO updateItem(UUID id, UpdatePlanItemDTO data, User user) {
        PlanItem item = itemRepository.findOwnedForUpdate(id, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Item não encontrado"));
        if (item.getCard() != null) {
            throw new InvalidFieldException("cardId", "Este item é gerenciado pela fatura do cartão.");
        }
        LocalDate dueDate = data.getDueDate();
        if (dueDate != null && (dueDate.getMonthValue() != item.getPlan().getMonth()
                || dueDate.getYear() != item.getPlan().getYear())) {
            throw new InvalidFieldException("dueDate", "Vencimento deve permanecer na competência do planejamento.");
        }
        Category category = null;
        if (data.hasCategoryId() && data.getCategoryId() != null) {
            category = categoryRepository.findByIdAndUserId(data.getCategoryId(), user.getId())
                    .orElseThrow(() -> new ResourceNotFoundException("Categoria não encontrada"));
        }
        // Validar todas as referências antes de modificar a entidade gerenciada.
        if (data.getDescription() != null) item.setDescription(data.getDescription());
        if (data.getAmount() != null) item.setAmount(data.getAmount());
        if (dueDate != null) item.setDueDate(dueDate);
        if (data.hasCategoryId()) item.setCategory(category);
        return convertToDTO(itemRepository.save(item));
    }

    @Transactional(readOnly = true)
    public MonthlyPlanDTO getPlanByMonth(User user, Integer month, Integer year) {
        MonthlyPlan plan = planRepository.findByUserIdAndMonthAndYearWithDetails(user.getId(), month, year)
                .orElse(null);
        if (plan == null) return new MonthlyPlanDTO(BigDecimal.ZERO, List.of());

        List<PlanItemDTO> items = plan.getItems().stream()
                .sorted(java.util.Comparator.comparing(PlanItem::getOrderIndex, java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder())))
                .map(this::convertToDTO)
                .collect(Collectors.toList());

        return new MonthlyPlanDTO(plan.getIncomeForecast(), items);
    }

    @Transactional
    public PlanItemDTO createItem(CreatePlanItemDTO data, User user) {
        log.info("Adicionando item ao planejamento.");
        int month = data.dueDate().getMonthValue();
        int year = data.dueDate().getYear();

        Category category = data.categoryId() == null ? null : categoryRepository
                .findByIdAndUserId(data.categoryId(), user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Categoria não encontrada"));

        lockPlan(user, month, year);
        MonthlyPlan plan = planRepository.getOrCreate(user.getId(), month, year, BigDecimal.ZERO);

        PlanItem item = new PlanItem();
        item.setDescription(data.description());
        item.setAmount(data.amount());
        item.setDueDate(data.dueDate());
        item.setStatus(data.status() != null ? data.status() : PlanItemStatus.PENDING);
        item.setPlan(plan);

        item.setCategory(category);

        item = itemRepository.save(item);
        return convertToDTO(item);
    }

    // A linha pode ainda não existir. Todos os criadores manuais da mesma competência
    // precisam aguardar o commit anterior antes de decidir entre criar e reutilizar o plano.
    private void lockPlan(User user, int month, int year) {
        entityManager.createNativeQuery("select 1 from pg_advisory_xact_lock(hashtextextended(cast(?1 as text), 0))")
                .setParameter(1, "planning-month:" + user.getId() + ":" + year + ":" + month)
                .getSingleResult();
    }

    @Transactional
    public void copyFromPreviousMonth(User user, Integer targetMonth, Integer targetYear) {
        LocalDate targetDate = LocalDate.of(targetYear, targetMonth, 1);
        LocalDate prevDate = targetDate.minusMonths(1);

        lockPlan(user, targetMonth, targetYear);

        MonthlyPlan prevPlan = planRepository.findByUserIdAndMonthAndYearWithDetails(
                user.getId(), prevDate.getMonthValue(), prevDate.getYear()
        ).orElseThrow(() -> new ResourceNotFoundException("Não há planejamento no mês anterior para copiar."));

        List<PlanItem> itemsToCopy = prevPlan.getItems();
        if (itemsToCopy == null) return;
        // A cópia também é um writer: não propagar vínculos legados inválidos.
        // Categorias vêm no fetch join; ler IDs de proxies não consulta cada usuário.
        for (PlanItem item : itemsToCopy) {
            if (item.getCard() == null && item.getCategory() != null
                    && !item.getCategory().getUser().getId().equals(user.getId())) {
                throw new ResourceNotFoundException("Categoria não encontrada");
            }
        }

        MonthlyPlan targetPlan = planRepository.getOrCreate(user.getId(), targetMonth, targetYear, prevPlan.getIncomeForecast());

        // Não existe vínculo de origem nos itens. Não mesclar por nome ou apagar itens do destino.
        if (itemRepository.existsByPlanIdAndCardIsNull(targetPlan.getId())) {
            throw new BusinessRuleException("Este mês já tem itens manuais. Para evitar duplicações, adicione os novos itens individualmente.");
        }

        for (PlanItem item : itemsToCopy) {
            if (item.getCard() != null) continue;
            String description = nextDescription(item.getDescription());
            if (description == null) continue;
            if (item.getDueDate() == null) {
                throw new BusinessRuleException("Há um item sem vencimento no mês anterior. Informe a data antes de copiar.");
            }

            PlanItem copy = new PlanItem();
            copy.setDescription(description);
            copy.setAmount(item.getAmount());
            copy.setCategory(item.getCategory());
            copy.setStatus(PlanItemStatus.PENDING);
            copy.setPlan(targetPlan);
            copy.setOrderIndex(item.getOrderIndex());
            copy.setDueDate(targetDate.withDayOfMonth(
                    Math.min(item.getDueDate().getDayOfMonth(), targetDate.lengthOfMonth())));
            itemRepository.save(copy);
        }
    }

    // Apenas a última parcela válida encerra a cópia. Outros sufixos são texto livre.
    private static String nextDescription(String description) {
        Matcher matcher = INSTALLMENT_PATTERN.matcher(description);
        if (!matcher.matches() || (matcher.group(2) == null) != (matcher.group(5) == null)) return description;
        try {
            int current = Integer.parseInt(matcher.group(3));
            int total = Integer.parseInt(matcher.group(4));
            if (current < 1 || current > total) return description;
            if (current == total) return null;
            String next = matcher.group(1).trim() + " " + (current + 1) + "/" + total;
            if (next.codePointCount(0, next.length()) > 255) {
                throw new BusinessRuleException("A próxima parcela ultrapassa 255 caracteres. Abrevie a descrição no mês anterior antes de copiar.");
            }
            return next;
        } catch (NumberFormatException outsideIntegerRange) {
            return description;
        }
    }

    @Transactional
    public void updateStatus(UUID id, PlanItemStatus status, User user) {
        log.info("Atualizando status do item.");
        PlanItem item = itemRepository.findOwnedForUpdate(id, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Item não encontrado"));

        if (item.getCard() != null && (status == PlanItemStatus.PAID || item.getStatus() == PlanItemStatus.PAID)) {
            throw new BusinessRuleException("O pagamento da fatura é gerenciado pela tela de Cartões.");
        }

        item.setStatus(status);
        itemRepository.save(item);
    }

    @Transactional
    public void updateIncomeForecast(User user, UpdateIncomeDTO dto) {
        lockPlan(user, dto.month(), dto.year());
        MonthlyPlan plan = planRepository.getOrCreate(user.getId(), dto.month(), dto.year(), dto.income());

        plan.setIncomeForecast(dto.income());
        planRepository.save(plan);
    }

    @Transactional
    public void delete(UUID id, User user) {
        PlanItem item = itemRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Item não encontrado"));

        if (!item.getPlan().getUser().getId().equals(user.getId())) {
            throw new ResourceNotFoundException("Item não encontrado");
        }

        if (item.getCard() != null) {
            throw new BusinessRuleException("Não é possível excluir um planejamento de fatura manualmente. Gerencie-o através das transações do cartão.");
        }

        itemRepository.delete(item);
    }

    private PlanItemDTO convertToDTO(PlanItem item) {
        return new PlanItemDTO(
                item.getId(),
                item.getDescription(),
                item.getAmount(),
                item.getDueDate(),
                item.getStatus(),
                item.getCategory() != null ? item.getCategory().getId() : null,
                item.getCategory() != null ? item.getCategory().getName() : null,
                item.getCategory() != null ? item.getCategory().getIcon() : null,
                item.getCategory() != null ? item.getCategory().getColor() : null,
                item.getCard() != null ? item.getCard().getId() : null
        );
    }

    @Transactional
    public void reorderItems(List<UUID> orderedIds, User user) {
        ownedOrder.reorder(orderedIds, PlanItem.class, "r.plan.user.id", user.getId(), null, null,
                "Item não encontrado", PlanItem::getId, PlanItem::setOrderIndex);
    }
}
