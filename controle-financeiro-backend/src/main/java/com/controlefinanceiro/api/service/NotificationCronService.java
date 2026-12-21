package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.planning.PlanItem;
import com.controlefinanceiro.api.domain.planning.PlanItemRepository;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.infra.mail.EmailService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

@Service
public class NotificationCronService {
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final Locale BRAZIL = Locale.forLanguageTag("pt-BR");

    private final UserRepository users;
    private final PlanItemRepository plans;
    private final WeeklyCashSummary cash;
    private final EmailService email;
    private final Clock clock;
    private final String recipient;

    public NotificationCronService(UserRepository users, PlanItemRepository plans, WeeklyCashSummary cash,
                                   EmailService email, Clock clock,
                                   @Value("${api.resend.allowed-recipient:}") String recipient) {
        this.users = users;
        this.plans = plans;
        this.cash = cash;
        this.email = email;
        this.clock = clock;
        this.recipient = recipient.strip();
    }

    private Optional<User> owner() {
        return recipient.isBlank() ? Optional.empty() : users.findUserByEmail(recipient);
    }

    public void notifyUpcomingBills() {
        owner().filter(User::isNotifContas).ifPresent(user -> {
            LocalDate tomorrow = LocalDate.now(clock).plusDays(1);
            List<PlanItem> items = plans.findPendingByUserIdAndDate(user.getId(), tomorrow);
            if (items.isEmpty()) return;

            NumberFormat money = NumberFormat.getCurrencyInstance(BRAZIL);
            BigDecimal total = BigDecimal.ZERO;
            StringBuilder body = new StringBuilder("<p>Pagamentos previstos para amanhã (")
                    .append(DATE.format(tomorrow)).append(")</p><ul>");
            for (PlanItem item : items) {
                body.append("<li>").append(HtmlUtils.htmlEscape(item.getDescription()))
                        .append(" — ").append(money.format(item.getAmount())).append("</li>");
                total = total.add(item.getAmount());
            }
            body.append("</ul><p>Total a pagar <strong>").append(money.format(total)).append("</strong></p>");
            email.sendScheduledEmail(user.getEmail(), "Contas que vencem amanhã", "Contas a vencer",
                    body.toString(), "bills:" + user.getId() + ":" + tomorrow);
        });
    }

    public void sendWeeklySummary() {
        LocalDate monday = LocalDate.now(clock).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate start = monday.minusWeeks(1);
        LocalDate end = monday.minusDays(1);
        owner().filter(User::isNotifSemanal).ifPresent(user ->
                cash.forUser(user.getId(), start, end).ifPresent(totals -> {
                    NumberFormat money = NumberFormat.getCurrencyInstance(BRAZIL);
                    String body = """
                            <p>Movimentações realizadas de %s a %s</p>
                            <ul><li>Entradas <strong>%s</strong></li>
                            <li>Saídas <strong>%s</strong></li></ul>
                            <p>Fluxo líquido <strong>%s</strong></p>
                            """.formatted(DATE.format(start), DATE.format(end),
                            money.format(totals.inflows()), money.format(totals.outflows()),
                            money.format(totals.inflows().subtract(totals.outflows())));
                    email.sendScheduledEmail(user.getEmail(), "Seu resumo semanal", "Fluxo de caixa da semana",
                            body, "weekly:" + user.getId() + ":" + start);
                }));
    }
}
