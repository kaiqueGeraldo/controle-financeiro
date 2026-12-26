package com.controlefinanceiro.api.support;

import com.controlefinanceiro.api.infra.mail.EmailService;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;

public final class RecoveryMailbox {
    private RecoveryMailbox() {}

    public static void capture(EmailService email, Path mailbox) {
        doAnswer(invocation -> {
            String to = invocation.getArgument(0);
            String code = invocation.getArgument(1);
            if (!to.matches("[a-zA-Z0-9._+-]+@example\\.invalid") || !code.matches("[0-9]{6}")) {
                throw new IllegalStateException("Invalid synthetic recovery message");
            }
            Files.writeString(mailbox.resolve(to + ".txt"), code);
            return null;
        }).when(email).sendRecoveryCode(anyString(), anyString());
    }
}
