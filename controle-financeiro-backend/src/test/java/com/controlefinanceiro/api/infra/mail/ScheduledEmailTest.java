package com.controlefinanceiro.api.infra.mail;

import com.controlefinanceiro.api.infra.operations.OperationsState;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class ScheduledEmailTest {
    private static final String OWNER = "owner@example.test";
    private static final String ID = "weekly:fd002a6c-4255-4abf-a65b-ff709f5afcec:2026-12-20";

    private final EmailService service = new EmailService();
    private final OkHttpClient client = mock(OkHttpClient.class);

    @BeforeEach
    void configure() throws Exception {
        ReflectionTestUtils.setField(service, "operations", new OperationsState(true, true));
        ReflectionTestUtils.setField(service, "allowedRecipient", OWNER);
        ReflectionTestUtils.setField(service, "fromEmail", "sender@example.test");
        ReflectionTestUtils.setField(service, "apiKey", "synthetic");
        ReflectionTestUtils.setField(service, "client", client);
        var call = mock(okhttp3.Call.class);
        when(call.execute()).thenThrow(new java.io.IOException("simulated lost response"));
        when(client.newCall(any(Request.class))).thenReturn(call);
    }

    private void send(String id) {
        service.sendScheduledEmail(OWNER, "subject", "title", "body", id);
    }

    @Test
    void stableOpaqueKeyAcrossLostResponsesAndDifferentKeyForNextOccurrence() {
        send(ID);
        send(ID);
        send(ID.replace("12-20", "12-27"));
        var requests = ArgumentCaptor.forClass(Request.class);
        verify(client, times(3)).newCall(requests.capture());
        var keys = requests.getAllValues().stream().map(r -> r.header("Idempotency-Key")).toList();
        assertThat(keys.get(0)).matches("scheduled-[0-9a-f]{64}").isEqualTo(keys.get(1)).isNotEqualTo(keys.get(2));
    }

    @Test
    void scheduledMailAlwaysRequiresAnExactAllowedRecipient() {
        service.sendScheduledEmail("other@example.test", "subject", "title", "body", ID);
        for (String scope : new String[]{null, "", "  ", "other@example.test"}) {
            ReflectionTestUtils.setField(service, "allowedRecipient", scope);
            send(ID);
        }
        String multiple = OWNER + ",other@example.test";
        ReflectionTestUtils.setField(service, "allowedRecipient", multiple);
        service.sendScheduledEmail(multiple, "subject", "title", "body", ID);
        verifyNoInteractions(client);
    }

    @Test
    void scheduledMailCannotConsumeTheOnlyHomologationDelivery() {
        ReflectionTestUtils.setField(service, "singleDelivery", true);
        send(ID);
        verifyNoInteractions(client);
        service.sendTemplatedEmail(OWNER, "subject", "title", "body");
        service.sendTemplatedEmail(OWNER, "subject", "title", "body");
        verify(client).newCall(any(Request.class));
    }

    @Test
    void refusesMaintenanceDisabledJobsAndMalformedIdsOrKeys() {
        for (String value : new String[]{null, "", "  ", "bad\r\nheader", OWNER, "a".repeat(129)}) {
            send(value);
        }
        ReflectionTestUtils.setField(service, "operations", new OperationsState(false, true));
        send(ID);
        ReflectionTestUtils.setField(service, "operations", new OperationsState(true, false));
        send(ID);
        ReflectionTestUtils.setField(service, "operations", new OperationsState(true, true));
        ReflectionTestUtils.setField(service, "apiKey", "bad\r\nheader");
        send(ID);
        verifyNoInteractions(client);
    }
}
