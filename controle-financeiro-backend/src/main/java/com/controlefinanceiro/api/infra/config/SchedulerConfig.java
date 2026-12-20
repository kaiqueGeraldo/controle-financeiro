package com.controlefinanceiro.api.infra.config;

import com.controlefinanceiro.api.service.HabitCronService;
import com.controlefinanceiro.api.service.InvoiceCronService;
import com.controlefinanceiro.api.service.MarketDataService;
import com.controlefinanceiro.api.service.NotificationCronService;
import lombok.RequiredArgsConstructor;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.springframework.scheduling.annotation.Scheduled;
import net.javacrumbs.shedlock.core.LockProvider;
import net.javacrumbs.shedlock.provider.jdbctemplate.JdbcTemplateLockProvider;
import net.javacrumbs.shedlock.spring.annotation.EnableSchedulerLock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;

import javax.sql.DataSource;

@Configuration
@ConditionalOnProperty(prefix = "app.operations", name = {"writers-enabled", "jobs-enabled"},
        havingValue = "true", matchIfMissing = true)
@EnableScheduling
@EnableSchedulerLock(defaultLockAtMostFor = "10m")
public class SchedulerConfig {

    @Bean
    public LockProvider lockProvider(DataSource dataSource) {
        return new JdbcTemplateLockProvider(
                JdbcTemplateLockProvider.Configuration.builder()
                        .withJdbcTemplate(new JdbcTemplate(dataSource))
                        .usingDbTime()
                        .build()
        );
    }

    @Bean
    @ConditionalOnProperty(prefix = "app.operations.jobs", name = "habits-enabled", havingValue = "true")
    HabitSchedule habitSchedule(HabitCronService service) {
        return new HabitSchedule(service);
    }

    @Bean
    @ConditionalOnProperty(prefix = "app.operations.jobs", name = "invoices-enabled", havingValue = "true")
    InvoiceSchedule invoiceSchedule(InvoiceCronService service) {
        return new InvoiceSchedule(service);
    }

    @Bean
    @ConditionalOnProperty(prefix = "app.operations.jobs", name = "quotes-enabled", havingValue = "true")
    QuoteSchedule quoteSchedule(MarketDataService service) {
        return new QuoteSchedule(service);
    }

    @Bean
    @ConditionalOnProperty(prefix = "app.operations.jobs", name = "reminders-enabled", havingValue = "true")
    ReminderSchedule reminderSchedule(NotificationCronService service) {
        return new ReminderSchedule(service);
    }

    @Bean
    @ConditionalOnProperty(prefix = "app.operations.jobs", name = "weekly-summary-enabled", havingValue = "true")
    WeeklySummarySchedule weeklySummarySchedule(NotificationCronService service) {
        return new WeeklySummarySchedule(service);
    }

    @RequiredArgsConstructor
    public static class HabitSchedule {
        private final HabitCronService service;

        @Scheduled(cron = "0 5 0 * * ?", zone = "${app.temporal.product-zone}")
        @SchedulerLock(name = "processDailyHabitsLock", lockAtLeastFor = "1m", lockAtMostFor = "10m")
        public void processDailyHabits() {
            service.processDailyHabits();
        }
    }

    @RequiredArgsConstructor
    public static class InvoiceSchedule {
        private final InvoiceCronService service;

        @Scheduled(cron = "0 5 0 * * ?", zone = "${app.temporal.product-zone}")
        @SchedulerLock(name = "processInvoiceClosingLock", lockAtLeastFor = "1m", lockAtMostFor = "10m")
        public void processInvoiceClosing() {
            service.processInvoiceClosing();
        }
    }

    @RequiredArgsConstructor
    public static class QuoteSchedule {
        private final MarketDataService service;

        @Scheduled(fixedDelay = 3_600_000)
        @SchedulerLock(name = "updateVariableIncomePricesLock", lockAtLeastFor = "1h", lockAtMostFor = "1h")
        public void updateVariableIncomePrices() {
            service.updateVariableIncomePrices();
        }
    }

    @RequiredArgsConstructor
    public static class ReminderSchedule {
        private final NotificationCronService service;

        @Scheduled(cron = "0 0 8 * * ?", zone = "${app.temporal.product-zone}")
        @SchedulerLock(name = "notifyUpcomingBillsLock", lockAtLeastFor = "1m", lockAtMostFor = "10m")
        public void notifyUpcomingBills() {
            service.notifyUpcomingBills();
        }
    }

    @RequiredArgsConstructor
    public static class WeeklySummarySchedule {
        private final NotificationCronService service;

        @Scheduled(cron = "0 0 8 * * MON", zone = "${app.temporal.product-zone}")
        @SchedulerLock(name = "sendWeeklySummaryLock", lockAtLeastFor = "1m", lockAtMostFor = "10m")
        public void sendWeeklySummary() {
            service.sendWeeklySummary();
        }
    }
}
