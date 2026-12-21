package com.controlefinanceiro.api.infra.config;

import com.controlefinanceiro.api.service.HabitCronService;
import com.controlefinanceiro.api.service.InvoiceCronService;
import com.controlefinanceiro.api.service.MarketDataService;
import com.controlefinanceiro.api.service.NotificationCronService;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.annotation.ScheduledAnnotationBeanPostProcessor;

import javax.sql.DataSource;
import java.time.Clock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class SchedulerSelectionTest {

    private final DataSource database = mock(DataSource.class);
    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(SchedulerConfig.class)
            .withPropertyValues("app.temporal.product-zone=America/Sao_Paulo")
            .withBean(DataSource.class, () -> database)
            .withInitializer(context -> {
                var beans = context.getBeanFactory();
                beans.registerSingleton("habitServiceMock", mock(HabitCronService.class));
                beans.registerSingleton("invoiceServiceMock", mock(InvoiceCronService.class));
                beans.registerSingleton("marketServiceMock", mock(MarketDataService.class));
                beans.registerSingleton("notificationServiceMock", mock(NotificationCronService.class));
            })
            .withBean(TaskScheduler.class, () -> {
                var scheduler = mock(TaskScheduler.class);
                when(scheduler.getClock()).thenReturn(Clock.systemUTC());
                return scheduler;
            });

    @ParameterizedTest
    @CsvSource({"true,false", "false,true", "false,false"})
    void eitherGlobalSwitchCanStopAllJobs(boolean writers, boolean jobs) {
        runner.withPropertyValues("app.operations.writers-enabled=" + writers,
                "app.operations.jobs-enabled=" + jobs,
                "app.operations.jobs.habits-enabled=true", "app.operations.jobs.invoices-enabled=true",
                "app.operations.jobs.quotes-enabled=true", "app.operations.jobs.reminders-enabled=true",
                "app.operations.jobs.weekly-summary-enabled=true").run(context -> {
            assertThat(context).hasNotFailed().doesNotHaveBean(SchedulerConfig.class)
                    .doesNotHaveBean(ScheduledAnnotationBeanPostProcessor.class);
            verifyNoInteractions(database);
        });
    }

    @Test
    void individualFlagWithoutGlobalPermissionCannotSchedule() {
        runner.withPropertyValues("app.operations.writers-enabled=true", "app.operations.jobs.quotes-enabled=true")
                .run(context -> assertThat(context).hasNotFailed().doesNotHaveBean(SchedulerConfig.class));
    }

    @Test
    void noRoutineIsImplicitlySelected() {
        runner.withPropertyValues("app.operations.writers-enabled=true", "app.operations.jobs-enabled=true")
                .run(context -> {
                    assertThat(context.getBean(ScheduledAnnotationBeanPostProcessor.class).getScheduledTasks()).isEmpty();
                    verifyNoInteractions(database);
                });
    }

    @ParameterizedTest
    @CsvSource({
            "habits,habitSchedule,processDailyHabits",
            "invoices,invoiceSchedule,processInvoiceClosing",
            "quotes,quoteSchedule,updateVariableIncomePrices",
            "reminders,reminderSchedule,notifyUpcomingBills",
            "weekly-summary,weeklySummarySchedule,sendWeeklySummary"
    })
    void oneOptInRegistersOnlyItsOwnLockedCallback(String flag, String bean, String method) {
        runner.withPropertyValues("app.operations.writers-enabled=true", "app.operations.jobs-enabled=true",
                "app.operations.jobs." + flag + "-enabled=true").run(context -> {
            assertThat(context).hasNotFailed().hasBean(bean);
            assertThat(context.getBean(ScheduledAnnotationBeanPostProcessor.class).getScheduledTasks()).hasSize(1);
            var callback = org.springframework.aop.support.AopUtils.getTargetClass(context.getBean(bean)).getMethod(method);
            assertThat(callback.getAnnotation(SchedulerLock.class).name()).isEqualTo(method + "Lock");
            var schedule = callback.getAnnotation(Scheduled.class);
            if (flag.equals("quotes")) {
                assertThat(schedule.fixedDelay()).isEqualTo(3_600_000L);
            } else {
                assertThat(schedule.zone()).isEqualTo("${app.temporal.product-zone}");
                assertThat(schedule.cron()).isEqualTo(switch (flag) {
                    case "reminders" -> "0 0 8 * * ?";
                    case "weekly-summary" -> "0 0 8 * * MON";
                    default -> "0 5 0 * * ?";
                });
            }
            verifyNoInteractions(database);
        });
    }
}
