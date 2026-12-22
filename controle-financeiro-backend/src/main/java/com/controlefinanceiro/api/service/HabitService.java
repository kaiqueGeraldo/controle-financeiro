package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.goal.*;
import com.controlefinanceiro.api.domain.habit.*;
import com.controlefinanceiro.api.domain.habit.dto.*;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.service.exception.BusinessRuleException;
import com.controlefinanceiro.api.service.exception.ResourceNotFoundException;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.UUID;

@Service
public class HabitService {
    @org.springframework.beans.factory.annotation.Autowired private FinancialInventoryGuard inventoryGuard;
    @Autowired private OwnedResourceOrder ownedOrder;
    @Autowired private HabitRepository habitRepository;
    @Autowired private HabitLogRepository habitLogRepository;
    @Autowired private GoalHistoryRepository goalHistoryRepository;
    @Autowired private GoalRepository goalRepository;
    @Autowired private EntityManager entityManager;
    @Autowired private Clock clock;

    @Transactional(readOnly = true)
    public List<HabitResponseDTO> listAll(User user) {
        return habitRepository.findAllByUserIdOrderByOrderIndexAsc(user.getId())
                .stream().map(HabitResponseDTO::new).toList();
    }

    @Transactional
    public HabitResponseDTO create(CreateHabitDTO data, User user) {
        inventoryGuard.writer(user.getId());
        Habit habit = new Habit();
        habit.setCreatedAt(LocalDateTime.now(clock));
        habit.setName(data.name());
        habit.setDescription(data.description());
        habit.setIcon(data.icon());
        habit.setColor(data.color());
        habit.setUser(user);
        configure(habit, data.frequency() == null ? HabitFrequency.DAILY : data.frequency(), data.weeklyGoal());
        if (data.goalId() != null) habit.setGoal(ownedNumericGoal(data.goalId(), user));
        return new HabitResponseDTO(habitRepository.save(habit));
    }

    @Transactional
    public void toggleHabit(UUID habitId, ToggleHabitDTO data, User user) {
        inventoryGuard.writer(user.getId());
        ZonedDateTime now = ZonedDateTime.now(clock);
        LocalDate today = now.toLocalDate();
        if (data.date() == null || data.date().isAfter(today)) {
            throw new BusinessRuleException("Dia do hábito deve ser hoje ou passado");
        }
        Habit habit = ownedHabitForUpdate(habitId, user);
        HabitLog entry = habitLogRepository.findByHabitIdAndDate(habitId, data.date()).orElseGet(() -> {
            HabitLog created = new HabitLog();
            created.setHabit(habit);
            created.setDate(data.date());
            created.setStatus(HabitStatus.PENDING);
            return created;
        });
        if (entry.getStatus() == HabitStatus.COMPLETED) {
            undoContribution(habit, entry, user);
            entry.setStatus(HabitStatus.PENDING);
        } else {
            addContribution(habit, entry, user, now);
            entry.setStatus(HabitStatus.COMPLETED);
        }
        habitLogRepository.saveAndFlush(entry);
        recalculate(habit, today);
    }

    private void addContribution(Habit habit, HabitLog entry, User user, ZonedDateTime now) {
        if (habit.getGoal() != null) {
            Goal goal = ownedNumericGoal(habit.getGoal().getId(), user);
            GoalHistory effect = new GoalHistory();
            effect.setGoal(goal);
            effect.setAmount(BigDecimal.ONE);
            effect.setNote("Check via Hábito: " + habit.getName());
            effect.recordAt(now);
            effect = goalHistoryRepository.save(effect);
            entry.setGoalHistoryId(effect.getId());
            goal.setCurrentValue(goal.getCurrentValue().add(BigDecimal.ONE));
            goalRepository.save(goal);
        }
        entry.setGoalEffectManaged(true);
    }

    private void undoContribution(Habit habit, HabitLog entry, User user) {
        if (!entry.isGoalEffectManaged() && habit.getGoal() != null) {
            throw new BusinessRuleException("Contribuição legada do hábito exige reconciliação explícita");
        }
        if (entry.getGoalHistoryId() == null) return; // No contribution, or already undone by the goal.
        GoalHistory effect = goalHistoryRepository.findById(entry.getGoalHistoryId())
                .orElseThrow(() -> new BusinessRuleException("Histórico vinculado indisponível"));
        Goal goal = ownedNumericGoal(effect.getGoal().getId(), user);
        if (goal.getCurrentValue().compareTo(effect.getAmount()) < 0) {
            throw new BusinessRuleException("Progresso insuficiente para desfazer a contribuição");
        }
        // Clear the FK before deleting the history, including schemas generated by Hibernate.
        entry.setGoalHistoryId(null);
        habitLogRepository.saveAndFlush(entry);
        goal.setCurrentValue(goal.getCurrentValue().subtract(effect.getAmount()));
        goalRepository.save(goal);
        goalHistoryRepository.delete(effect);
    }

    private Goal ownedNumericGoal(UUID id, User user) {
        Goal goal = entityManager.find(Goal.class, id, LockModeType.PESSIMISTIC_WRITE);
        if (goal == null) throw new ResourceNotFoundException("Meta não encontrada");
        if (!goal.getUser().getId().equals(user.getId())) throw new ResourceNotFoundException("Meta não encontrada");
        if (goal.getType() != GoalType.NUMERIC) {
            throw new BusinessRuleException("O hábito exige meta numérica do mesmo usuário");
        }
        return goal;
    }

    private Habit ownedHabitForUpdate(UUID id, User user) {
        Habit habit = habitRepository.findForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Hábito não encontrado"));
        if (!habit.getUser().getId().equals(user.getId())) throw new ResourceNotFoundException("Hábito não encontrado");
        return habit;
    }

    private void recalculate(Habit habit, LocalDate today) {
        today = HabitStreakCalculator.calendarDay(habit, today);
        List<HabitLog> logs = habitLogRepository.findAllByHabitIdAndDateLessThanEqualOrderByDateAsc(habit.getId(), today);
        // Repair derived absence statuses when neighboring days are corrected.
        for (int i = 0; i < logs.size(); i++) {
            HabitLog entry = logs.get(i);
            if (entry.getStatus() == HabitStatus.SKIPPED || entry.getStatus() == HabitStatus.FAILED) {
                boolean forgiven = i > 0 && logs.get(i - 1).getDate().equals(entry.getDate().minusDays(1))
                        && logs.get(i - 1).getStatus() == HabitStatus.COMPLETED;
                entry.setStatus(forgiven ? HabitStatus.SKIPPED : HabitStatus.FAILED);
            }
        }
        HabitStreakCalculator.apply(habit, logs, today);
        habitRepository.save(habit);
    }

    private void configure(Habit habit, HabitFrequency frequency, Integer weeklyGoal) {
        if (frequency == HabitFrequency.WEEKLY_GOAL && (weeklyGoal == null || weeklyGoal < 1 || weeklyGoal > 7)) {
            throw new BusinessRuleException("Meta semanal deve estar entre 1 e 7");
        }
        habit.setFrequency(frequency);
        habit.setWeeklyGoal(frequency == HabitFrequency.WEEKLY_GOAL ? weeklyGoal : null);
    }

    @Transactional
    public HabitResponseDTO update(UUID id, UpdateHabitDTO data, User user) {
        inventoryGuard.writer(user.getId());
        LocalDate today = LocalDate.now(clock);
        Habit habit = ownedHabitForUpdate(id, user);
        if (data.name() != null) habit.setName(data.name());
        if (data.description() != null) habit.setDescription(data.description());
        if (data.icon() != null) habit.setIcon(data.icon());
        if (data.color() != null) habit.setColor(data.color());
        configure(habit, data.frequency() == null ? habit.getFrequency() : data.frequency(),
                data.weeklyGoal() == null ? habit.getWeeklyGoal() : data.weeklyGoal());
        if (data.goalId() != null) habit.setGoal(ownedNumericGoal(data.goalId(), user));
        recalculate(habit, today);
        return new HabitResponseDTO(habit);
    }

    @Transactional
    public void delete(UUID id, User user) {
        inventoryGuard.writer(user.getId());
        habitRepository.delete(ownedHabitForUpdate(id, user));
    }

    @Transactional
    public void reorder(List<UUID> orderedIds, User user) {
        ownedOrder.reorder(orderedIds, Habit.class, "r.user.id", user.getId(), null, null,
                "Hábito não encontrado", Habit::getId, Habit::setOrderIndex);
    }
}
