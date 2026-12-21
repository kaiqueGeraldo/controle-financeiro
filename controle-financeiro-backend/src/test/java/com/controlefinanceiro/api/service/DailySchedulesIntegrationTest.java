package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.habit.HabitSchemaInitializer;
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

import java.time.*;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@SpringBootTest(properties = {
        "app.operations.writers-enabled=true", "app.operations.jobs-enabled=true",
        "app.operations.jobs.invoices-enabled=true", "app.operations.jobs.habits-enabled=true",
        "api.resend.allowed-recipient=owner@example.invalid"
})
@ContextConfiguration(initializers = HabitSchemaInitializer.class)
class DailySchedulesIntegrationTest extends PostgresIntegrationTest {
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
    @Autowired SchedulerConfig.InvoiceSchedule billing;
    @Autowired SchedulerConfig.HabitSchedule daily;
    @MockitoBean InvoiceCronService invoices;
    @MockitoBean HabitCronService habits;

    @Test
    void duplicateTriggersAreSuppressedWithoutBlockingTheOtherDailyJob() throws Exception {
        var entered = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        doAnswer(invocation -> {
            entered.countDown();
            assertThat(release.await(15, TimeUnit.SECONDS)).isTrue();
            return null;
        }).when(invoices).processInvoiceClosing();

        try (var executor = Executors.newSingleThreadExecutor()) {
            var first = executor.submit(billing::processInvoiceClosing);
            try {
                assertThat(entered.await(10, TimeUnit.SECONDS)).isTrue();
                billing.processInvoiceClosing();
                daily.processDailyHabits();
                daily.processDailyHabits();
                verify(habits).processDailyHabits();
                verify(invoices).processInvoiceClosing();
                assertThat(sql.queryForObject("""
                        select count(*) from shedlock where lock_until > now()
                        and name in ('processInvoiceClosingLock','processDailyHabitsLock')
                        """, Integer.class)).isEqualTo(2);
            } finally {
                release.countDown();
            }
            first.get(10, TimeUnit.SECONDS);
        }
    }
}
