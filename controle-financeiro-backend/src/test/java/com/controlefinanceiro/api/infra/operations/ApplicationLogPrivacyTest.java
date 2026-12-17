package com.controlefinanceiro.api.infra.operations;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.controlefinanceiro.api.controller.CreditCardController;
import com.controlefinanceiro.api.domain.card.dto.CreateCardDTO;
import com.controlefinanceiro.api.domain.card.dto.CreateCardTransactionDTO;
import com.controlefinanceiro.api.domain.user.User;
import com.controlefinanceiro.api.domain.user.UserRepository;
import com.controlefinanceiro.api.infra.exception.ResourceExceptionHandler;
import com.controlefinanceiro.api.infra.mail.EmailService;
import com.controlefinanceiro.api.infra.security.SecurityFilter;
import com.controlefinanceiro.api.infra.security.TokenService;
import com.controlefinanceiro.api.service.AuthService;
import com.controlefinanceiro.api.service.CreditCardService;
import com.controlefinanceiro.api.service.exception.BusinessRuleException;
import com.controlefinanceiro.api.service.exception.InvalidFieldException;
import com.controlefinanceiro.api.service.exception.ResourceNotFoundException;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class ApplicationLogPrivacyTest {
    private static final String MARKER = "synthetic-private-marker";
    private static final String EMAIL = MARKER + "@example.invalid";

    @Test
    void recoverySendsCodeOnlyToMockedMail() {
        var owner = owner();
        var users = mock(UserRepository.class);
        when(users.findByEmail(EMAIL)).thenReturn(owner);
        var mail = mock(EmailService.class);
        var auth = new AuthService();
        ReflectionTestUtils.setField(auth, "userRepository", users);
        ReflectionTestUtils.setField(auth, "emailService", mail);
        ReflectionTestUtils.setField(auth, "clock", Clock.systemUTC());
        try (var logs = new Events(AuthService.class)) {
            auth.recoverPassword(EMAIL);
            assertThat(owner.getRecoveryToken()).isNotBlank();
            verify(mail).sendTemplatedEmail(eq(EMAIL), anyString(), anyString(), contains(owner.getRecoveryToken()));
            assertThat(logs.messages()).contains("recuperação")
                    .doesNotContain(MARKER, owner.getId().toString(), owner.getRecoveryToken());
        }
    }

    @Test
    void invalidTokenDoesNotLogRawPathOrAuthorization() throws Exception {
        var filter = new SecurityFilter();
        ReflectionTestUtils.setField(filter, "tokenService", mock(TokenService.class));
        var request = new MockHttpServletRequest("POST", "/" + MARKER);
        request.addHeader("Authorization", "Bearer private-token-example");
        try (var logs = new Events(SecurityFilter.class)) {
            filter.doFilter(request, new MockHttpServletResponse(), new MockFilterChain());
            assertThat(logs.messages()).contains("Token inválido").doesNotContain(MARKER, "private-token-example");
        }
    }

    @Test
    void financialRequestsRetainOperationWithoutAmountsNamesOrIdentifiers() {
        var owner = owner();
        var card = UUID.randomUUID();
        var category = UUID.randomUUID();
        var amount = new BigDecimal("875432.19");
        var controller = new CreditCardController();
        ReflectionTestUtils.setField(controller, "service", mock(CreditCardService.class));
        try (var logs = new Events(CreditCardController.class)) {
            controller.create(new CreateCardDTO(MARKER, "4312", amount, 5, 10, "Visa", null), owner);
            controller.createTransaction(new CreateCardTransactionDTO(MARKER, amount,
                    LocalDate.of(2026, 1, 1), null, category, card, 1), owner);
            assertThat(logs.messages()).contains("Criar cartão", "Registrar compra")
                    .doesNotContain(MARKER, "4312", amount.toString(), owner.getId().toString(),
                            card.toString(), category.toString());
        }
    }

    @Test
    void errorEventsKeepStatusAndFailureClassWithoutRequestOrThrowable() {
        var request = new MockHttpServletRequest("GET", "/private-path-example");
        var handler = new ResourceExceptionHandler();
        try (var logs = new Events(ResourceExceptionHandler.class)) {
            handler.invalidField(new InvalidFieldException("private-field-example", MARKER), request);
            handler.businessRule(new BusinessRuleException(MARKER), request);
            handler.entityNotFound(new ResourceNotFoundException(MARKER), request);
            handler.concurrencyFailure(new RuntimeException(MARKER), request);
            var result = handler.globalException(new IllegalStateException(MARKER), request);
            assertThat(result.getBody().path()).isEqualTo(request.getRequestURI());
            assertThat(logs.messages()).contains("400", "404", "409", "500", "IllegalStateException")
                    .doesNotContain(MARKER, "private-path-example", "private-field-example");
        }
    }

    private static User owner() {
        var owner = new User();
        owner.setId(UUID.randomUUID());
        owner.setNome(MARKER);
        owner.setEmail(EMAIL);
        return owner;
    }

    private static final class Events implements AutoCloseable {
        private final Logger logger;
        private final ListAppender<ILoggingEvent> appender = new ListAppender<>();

        Events(Class<?> source) {
            logger = (Logger) LoggerFactory.getLogger(source);
            appender.start();
            logger.addAppender(appender);
        }

        String messages() {
            assertThat(appender.list).isNotEmpty().allSatisfy(event -> assertThat(event.getThrowableProxy()).isNull());
            return String.join("\n", appender.list.stream().map(ILoggingEvent::getFormattedMessage).toList());
        }

        @Override public void close() {
            logger.detachAppender(appender);
            appender.stop();
        }
    }
}
