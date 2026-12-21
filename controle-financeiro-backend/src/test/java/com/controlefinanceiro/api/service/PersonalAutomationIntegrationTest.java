package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.habit.HabitSchemaInitializer;
import com.controlefinanceiro.api.domain.investment.*;
import com.controlefinanceiro.api.domain.planning.*;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.infra.config.SchedulerConfig;
import com.controlefinanceiro.api.support.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.*;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@SpringBootTest(properties = {
        "app.operations.writers-enabled=true", "app.operations.jobs-enabled=true",
        "app.operations.jobs.reminders-enabled=true", "app.operations.jobs.weekly-summary-enabled=true",
        "api.resend.allowed-recipient=owner@example.invalid"
})
@ContextConfiguration(initializers = HabitSchemaInitializer.class)
class PersonalAutomationIntegrationTest extends PostgresIntegrationTest {
    // Trigger the real proxied methods explicitly, independent of the machine clock.
    @TestConfiguration
    static class ManualSchedule {
        @Bean
        TaskScheduler taskScheduler() {
            TaskScheduler scheduler = mock(TaskScheduler.class);
            when(scheduler.getClock()).thenReturn(Clock.systemUTC());
            return scheduler;
        }
    }

    @Autowired JdbcTemplate sql;
    @Autowired UserRepository users;
    @Autowired MonthlyPlanRepository plans;
    @Autowired PlanItemRepository items;
    @Autowired InvestmentRepository investments;
    @Autowired SchedulerConfig.ReminderSchedule reminder;
    @Autowired SchedulerConfig.WeeklySummarySchedule weekly;

    private final Clock clock = Clock.fixed(Instant.parse("2027-01-01T02:59:59Z"), ZoneId.of("America/Sao_Paulo"));
    @MockitoBean WeeklyCashSummary cash;

    private User owner(String email) {
        User user = new User();
        user.setEmail(email);
        user.setSenha("synthetic");
        user.setNome("Test");
        user.setNotifContas(true);
        user.setNotifSemanal(true);
        return users.save(user);
    }

    private void item(User user, String description, PlanItemStatus status, int amount, LocalDate due) {
        PlanItem item = new PlanItem();
        item.setPlan(plans.getOrCreate(user.getId(), due.getMonthValue(), due.getYear(), BigDecimal.ZERO));
        item.setDescription(description);
        item.setDueDate(due);
        item.setAmount(BigDecimal.valueOf(amount));
        item.setStatus(status);
        items.saveAndFlush(item);
    }

    @Test @Transactional
    void selectsOnlyUnpaidPositiveAmountsAcrossYearBoundary() {
        User owner = owner("owner@example.invalid");
        LocalDate due = LocalDate.of(2027, 1, 1);
        item(owner, "Luz", PlanItemStatus.PENDING, 33, due);
        item(owner, "Pago", PlanItemStatus.PAID, 17, due);
        item(owner, "Guardado", PlanItemStatus.SAVED, 13, due);
        item(owner, "Zerada", PlanItemStatus.PENDING, 0, due);
        item(owner, "Depois", PlanItemStatus.PENDING, 9, due.plusDays(1));
        item(owner("other@example.invalid"), "Outro", PlanItemStatus.PENDING, 25, due);
        new NotificationCronService(users, items, cash, emailService, clock, owner.getEmail()).notifyUpcomingBills();
        verify(emailService).sendScheduledEmail(eq(owner.getEmail()), anyString(), anyString(),
                argThat(html -> html.contains("Luz") && html.contains("33,00") && html.contains("01/01/2027")
                        && !html.matches("(?s).*(Pago|Guardado|Zerada|Depois|Outro).*")),
                eq("bills:" + owner.getId() + ":2027-01-01"));
    }

    @Test @Transactional
    void zeroQuantityNeverEntersEitherQuoteQuery() {
        var user = owner("market@example.invalid");
        for (int i=0; i<2; i++) {
            var asset = new Investment();
            asset.setUser(user);
            asset.setTicker("TEST" + i);
            asset.setName("Teste " + i);
            asset.setType(InvestType.STOCK);
            asset.setQuantityAndCost(BigDecimal.valueOf(i), BigDecimal.valueOf(i));
            investments.saveAndFlush(asset);
        }
        var types = List.of(InvestType.STOCK);
        assertThat(investments.findDistinctTickersByTypes(types)).containsExactly("TEST1");
        assertThat(investments.findQuotePositions(List.of("TEST0","TEST1"), types))
                .extracting(InvestmentRepository.QuotePosition::getTicker).containsExactly("TEST1");
    }

    @Test
    void concurrentWeeklyCallbacksEnterOnceWhileIndependentReminderCanProceed() throws Exception {
        User owner = owner("owner@example.invalid");
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        when(cash.forUser(eq(owner.getId()), any(), any())).thenAnswer(call -> {
            started.countDown();
            if (!release.await(15, TimeUnit.SECONDS)) throw new IllegalStateException("timeout");
            return Optional.of(new WeeklyCashSummary.Totals(BigDecimal.TEN, BigDecimal.ONE));
        });
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(weekly::sendWeeklySummary);
            try {
                assertThat(started.await(10, TimeUnit.SECONDS)).isTrue();
                pool.submit(weekly::sendWeeklySummary).get(5, TimeUnit.SECONDS);
                reminder.notifyUpcomingBills();
                assertThat(sql.queryForObject("select count(*) from shedlock where name = 'notifyUpcomingBillsLock'",
                        Integer.class)).isEqualTo(1);
                verify(cash, times(1)).forUser(eq(owner.getId()), any(), any());
                verifyNoInteractions(emailService);
            } finally {
                release.countDown();
            }
            first.get(5, TimeUnit.SECONDS);
            verify(emailService, times(1)).sendScheduledEmail(eq(owner.getEmail()), anyString(), anyString(),
                    anyString(), startsWith("weekly:" + owner.getId() + ":"));
        } finally {
            users.delete(owner);
        }
    }
}
