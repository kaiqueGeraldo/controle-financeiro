package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.planning.PlanItem;
import com.controlefinanceiro.api.domain.planning.PlanItemRepository;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.infra.mail.EmailService;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

import static org.mockito.Mockito.*;

class NotificationCronServiceTest {
    private final UserRepository users = mock(UserRepository.class);
    private final PlanItemRepository plans = mock(PlanItemRepository.class);
    private final WeeklyCashSummary cash = mock(WeeklyCashSummary.class);
    private final EmailService mail = mock(EmailService.class);
    private final User owner = new User();
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-21T11:00:00Z"), ZoneId.of("America/Sao_Paulo"));

    private NotificationCronService service(String address) {
        owner.setId(UUID.randomUUID());
        owner.setEmail(address);
        when(users.findUserByEmail(address)).thenReturn(Optional.of(owner));
        return new NotificationCronService(users, plans, cash, mail, clock, address);
    }

    @Test void noRecipientOrOptOutSkipsBothQueries() {
        var blank = service("");
        blank.sendWeeklySummary();
        blank.notifyUpcomingBills();
        verifyNoInteractions(users);
        var cron = service("owner@example.invalid");
        owner.setNotifSemanal(false);
        owner.setNotifContas(false);
        cron.sendWeeklySummary();
        cron.notifyUpcomingBills();
        verifyNoInteractions(cash, plans, mail);
    }

    @Test void previousClosedWeekOnlyAndCompleteCoverage() {
        var cron = service("owner@example.invalid");
        owner.setNotifSemanal(true);
        when(cash.forUser(owner.getId(), LocalDate.parse("2026-12-14"), LocalDate.parse("2026-12-20")))
                .thenReturn(Optional.empty()).thenReturn(Optional.of(
                        new WeeklyCashSummary.Totals(new BigDecimal("100"), new BigDecimal("40.75"))));
        cron.sendWeeklySummary();
        verifyNoInteractions(mail);
        cron.sendWeeklySummary();
        verify(mail).sendScheduledEmail(eq(owner.getEmail()), anyString(), anyString(),
                argThat(body -> body.contains("14/12/2026 a 20/12/2026") && body.contains("59,25")),
                eq("weekly:" + owner.getId() + ":2026-12-14"));
    }

    @Test void remindersEscapeTextAndIgnoreEmptyDay() {
        var cron = service("owner@example.invalid");
        owner.setNotifContas(true);
        PlanItem item = new PlanItem();
        item.setDescription("<b> &");
        item.setAmount(new BigDecimal("50.99"));
        when(plans.findPendingByUserIdAndDate(owner.getId(), LocalDate.parse("2026-12-22")))
                .thenReturn(List.of()).thenReturn(List.of(item));
        cron.notifyUpcomingBills();
        verifyNoInteractions(mail);
        cron.notifyUpcomingBills();
        verify(mail).sendScheduledEmail(eq(owner.getEmail()), anyString(), anyString(),
                argThat(body -> body.contains("&lt;b&gt; &amp;") && body.contains("50,99")),
                eq("bills:" + owner.getId() + ":2026-12-22"));
    }
}
