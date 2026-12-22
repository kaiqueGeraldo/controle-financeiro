package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.event.InvoiceChangedEvent;
import com.controlefinanceiro.api.domain.card.CardTransactionRepository;
import com.controlefinanceiro.api.domain.card.Invoice;
import com.controlefinanceiro.api.domain.card.CardPaymentRepository;
import com.controlefinanceiro.api.domain.card.InvoiceRepository;
import com.controlefinanceiro.api.domain.card.InvoiceStatus;
import com.controlefinanceiro.api.domain.card.CreditCardRepository;
import com.controlefinanceiro.api.infra.mail.EmailService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.text.NumberFormat;
import java.util.Locale;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.HtmlUtils;

@Slf4j
@Service
public class InvoiceCronService {

    @Autowired private InvoiceRepository invoiceRepository;
    @Autowired private CreditCardRepository cardRepository;
    @Autowired private CardTransactionRepository transactionRepository;
    @Autowired private CardPaymentRepository payments;
    @Autowired private EmailService emailService;
    @Autowired private TransactionTemplate transactionTemplate;
    @Autowired private Clock clock;
    @Autowired private FinancialInventoryGuard inventoryGuard;

    @Autowired private ApplicationEventPublisher events;

    // A caller transaction would defer commit until after the notification.
    @Transactional(propagation = Propagation.NEVER)
    public void processInvoiceClosing() {
        LocalDate today = LocalDate.now(clock);
        int failures = 0;
        for (Invoice candidate : invoiceRepository.findForClosing(today)) {
            try {
                ClosingNotice notice = transactionTemplate.execute(status -> close(candidate, today));
                if (notice != null) notifyClosing(notice);
            } catch (RuntimeException e) {
                failures++;
                log.error("CRON-INVOICE: Falha no processamento da fatura (tipo={}).", e.getClass().getSimpleName());
            }
        }
        if (failures > 0) throw new IllegalStateException("Falha ao processar " + failures + " fatura(s)");
    }

    private ClosingNotice close(Invoice candidate, LocalDate today) {
        UUID owner = candidate.getCard().getUser().getId();
        inventoryGuard.writer(owner);
        var card = cardRepository.findByIdForUpdate(candidate.getCard().getId()).orElseThrow();
        Invoice current = invoiceRepository.findByIdForUpdate(candidate.getId()).orElseThrow();
        if (!owner.equals(card.getUser().getId()) || !card.getId().equals(current.getCard().getId())
                || current.getStatus() != InvoiceStatus.OPEN || current.getClosingDate() == null
                || today.isBefore(current.getClosingDate())) return null;

        boolean rolled = invoiceRepository.includeRolled(current);
        if (current.getDueDate() == null || current.getDueDate().isBefore(current.getClosingDate())
                || transactionRepository.countLegacyAdjustmentsUpTo(
                        card.getId(), current.getMonth(), current.getYear(), rolled) > 0) {
            log.warn("CRON-INVOICE: Fatura requer conciliação antes do fechamento.");
            return null;
        }

        BigDecimal remaining = transactionRepository.sumOutstandingUpTo(
                card.getId(), current.getMonth(), current.getYear(), rolled);
        if (remaining.signum() < 0) throw new IllegalStateException("Saldo de fatura inconsistente.");
        boolean settled = remaining.signum() == 0
                && (transactionRepository.sumAmountByInvoiceId(current.getId()).signum() > 0
                    || payments.existsByInvoiceId(current.getId()));
        current.setStatus(settled ? InvoiceStatus.PAID : InvoiceStatus.CLOSED);
        invoiceRepository.save(current);
        if (settled) events.publishEvent(new InvoiceChangedEvent(current));

        // Archive preserves liabilities. Catch-up never sends old notices.
        var user = card.getUser();
        if (remaining.signum() == 0 || card.isArchived() || !user.isNotifContas()
                || !today.equals(current.getClosingDate())) return null;
        return new ClosingNotice(current.getId(), user.getEmail(), card.getName(), today, current.getDueDate(), remaining);
    }

    private void notifyClosing(ClosingNotice notice) {
        String amount = NumberFormat.getCurrencyInstance(Locale.forLanguageTag("pt-BR")).format(notice.remaining());
        String body = """
                <p>A fatura do seu cartão <strong>%s</strong> fechou.</p>
                <p>Saldo a pagar no fechamento <strong>%s</strong></p>
                <p>Vencimento em <strong>%s</strong>.</p>
                """.formatted(HtmlUtils.htmlEscape(notice.cardName()), amount,
                        notice.dueDate().format(DateTimeFormatter.ofPattern("dd/MM/uuuu")));
        emailService.sendScheduledEmail(notice.email(), "Sua fatura fechou", "Fatura fechada", body,
                "invoice:" + notice.invoiceId() + ":" + notice.closingDate());
    }

    private record ClosingNotice(UUID invoiceId, String email, String cardName, LocalDate closingDate,
                                 LocalDate dueDate, BigDecimal remaining) {}
}
