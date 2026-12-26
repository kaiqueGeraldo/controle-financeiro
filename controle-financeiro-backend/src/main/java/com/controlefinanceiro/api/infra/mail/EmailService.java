package com.controlefinanceiro.api.infra.mail;

import com.controlefinanceiro.api.infra.operations.OperationsState;
import lombok.extern.slf4j.Slf4j;
import okhttp3.MediaType;
import com.controlefinanceiro.api.infra.ProviderHttpClient;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

@Slf4j
@Service
public class EmailService {

    private static final Pattern DELIVERY_ID = Pattern.compile(
            "(?:weekly|bills|invoice):[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}:[0-9]{4}-[0-9]{2}-[0-9]{2}");
    private static final Pattern MAILBOX = Pattern.compile("[^\\s@,;<>\\p{Cntrl}]+@[^\\s@,;<>\\p{Cntrl}]+");
    private static final JsonMapper REQUEST_MAPPER = JsonMapper.builder().build();
    private static final MediaType JSON = MediaType.get("application/json");

    private final OkHttpClient client = ProviderHttpClient.singleAttempt(Duration.ofSeconds(15));

    @Autowired private OperationsState operations;

    @Value("${api.resend.key}")
    private String apiKey;

    @Value("${api.resend.from}")
    private String fromEmail;

    @Value("${api.resend.allowed-recipient:}")
    private String allowedRecipient;

    @Value("${api.resend.single-delivery:false}")
    private boolean singleDelivery;

    private final AtomicBoolean deliveryReserved = new AtomicBoolean();

    @Async("emailTaskExecutor")
    public void sendTemplatedEmail(String to, String subject, String title, String bodyContent) {
        send(to, subject, title, bodyContent, UUID.randomUUID().toString(), Delivery.RESTRICTED);
    }

    @Async("emailTaskExecutor")
    public void sendRecoveryCode(String registeredEmail, String code) {
        if (registeredEmail == null || !MAILBOX.matcher(registeredEmail).matches()
                || code == null || !code.matches("[0-9]{6}")) return;
        String body = "<p>Use o código abaixo para redefinir sua senha.</p>"
                + "<div style=\"font-size:28px;font-weight:bold;letter-spacing:6px;text-align:center\">" + code + "</div>"
                + "<p>O código expira em 10 minutos. Se não solicitou a alteração, ignore esta mensagem.</p>";
        send(registeredEmail, "Recuperação de Senha - Controle Financeiro", "Recuperação de Senha",
                body, UUID.randomUUID().toString(), Delivery.RECOVERY);
    }

    private enum Delivery { RESTRICTED, RECOVERY }

    // Keep the scheduler lock until the bounded HTTP attempt has finished.
    public void sendScheduledEmail(String to, String subject, String title, String body, String deliveryId) {
        if (!operations.jobsEnabled() || singleDelivery || allowedRecipient == null
                || !allowedRecipient.equals(to) || !MAILBOX.matcher(to).matches()) return;
        if (deliveryId == null || !DELIVERY_ID.matcher(deliveryId).matches()) return;
        try {
            LocalDate.parse(deliveryId.substring(deliveryId.lastIndexOf(':') + 1));
        } catch (DateTimeParseException invalidDate) {
            return;
        }
        send(to, subject, title, body, scheduledKey(deliveryId), Delivery.RESTRICTED);
    }

    private static String scheduledKey(String deliveryId) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(deliveryId.getBytes(StandardCharsets.UTF_8));
            return "scheduled-" + HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 indisponível", e);
        }
    }

    private void send(String to, String subject, String title, String bodyContent, String idempotencyKey, Delivery delivery) {
        if (!operations.writersEnabled()) return;
        boolean recipientRestricted = allowedRecipient != null && !allowedRecipient.isBlank();
        if (singleDelivery && !recipientRestricted) return;
        if (recipientRestricted && (singleDelivery || delivery == Delivery.RESTRICTED)
                && !allowedRecipient.equals(to)) return;
        if (apiKey == null || apiKey.isBlank()
                || !apiKey.chars().allMatch(value -> value >= 33 && value <= 126)) {
            log.warn("Credencial do Resend ausente ou inválida.");
            return;
        }
        if (singleDelivery && !deliveryReserved.compareAndSet(false, true)) return;
        try {
            var payload = REQUEST_MAPPER.writeValueAsString(Map.of(
                    "from", "Controle Financeiro <" + fromEmail + ">",
                    "to", List.of(to),
                    "subject", subject,
                    "html", buildHtmlTemplate(title, bodyContent)));
            var request = new Request.Builder()
                    .url("https://api.resend.com/emails")
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Idempotency-Key", idempotencyKey)
                    .post(RequestBody.create(payload, JSON))
                    .build();
            try (var response = client.newCall(request).execute()) {
                if (response.isSuccessful()) {
                    log.info("Envio aceito pelo Resend.");
                } else {
                    log.warn("Falha no envio pelo Resend (status={}).", response.code());
                }
            }
        } catch (IOException | RuntimeException e) {
            log.error("Falha no envio pelo Resend (tipo={}).", e.getClass().getSimpleName());
        }
    }

    private String buildHtmlTemplate(String title, String body) {
        return """
        <!DOCTYPE html>
        <html>
        <body style="margin: 0; padding: 0; background-color: #09090b; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #f4f4f5;">
            <table width="100%%" cellpadding="0" cellspacing="0" style="background-color: #09090b; padding: 40px 20px;">
                <tr>
                    <td align="center">
                        <table width="100%%" style="max-width: 600px; background-color: #18181b; border: 1px solid #27272a; border-radius: 16px; overflow: hidden; text-align: left;" cellpadding="0" cellspacing="0">
                            <tr>
                                <td style="padding: 32px; text-align: center; border-bottom: 1px solid #27272a; background-color: #09090b;">
                                    <h1 style="color: #10b981; margin: 0; font-size: 24px; letter-spacing: -0.5px;">Controle Financeiro</h1>
                                </td>
                            </tr>
                            <tr>
                                <td style="padding: 32px;">
                                    <h2 style="color: #ffffff; margin-top: 0; font-size: 20px;">%s</h2>
                                    <div style="color: #a1a1aa; line-height: 1.6; font-size: 16px;">
                                        %s
                                    </div>
                                </td>
                            </tr>
                            <tr>
                                <td style="padding: 24px; text-align: center; background-color: #09090b; border-top: 1px solid #27272a;">
                                    <p style="color: #52525b; margin: 0; font-size: 12px;">Feito com 💚 por Kaique</p>
                                    <p style="color: #52525b; margin: 4px 0 0 0; font-size: 12px;">© 2026 Todos os direitos reservados.</p>
                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>
            </table>
        </body>
        </html>
        """.formatted(HtmlUtils.htmlEscape(title), body);
    }
}
