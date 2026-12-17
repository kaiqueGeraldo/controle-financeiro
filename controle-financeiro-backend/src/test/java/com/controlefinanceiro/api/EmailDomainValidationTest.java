package com.controlefinanceiro.api;

import com.controlefinanceiro.api.domain.auth.dto.RegisterRequestDTO;
import com.controlefinanceiro.api.domain.auth.dto.LoginRequestDTO;
import com.controlefinanceiro.api.domain.user.dto.UpdateProfileDTO;
import jakarta.validation.Validation;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class EmailDomainValidationTest {
    @ParameterizedTest
    @ValueSource(strings = {"name@oioi", "name@", "a b@example.com", "name@-host.com", "name@host-.com", "name@example..com", "name@@example.com"})
    void rejectsIncompleteDomainsAtBothWriteBoundaries(String email) {
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            var validator = factory.getValidator();
            assertFalse(validator.validate(new RegisterRequestDTO("Pessoa", email, "Senha123!")).isEmpty());
            assertFalse(validator.validate(new UpdateProfileDTO("Pessoa", email)).isEmpty());
        }
    }
    @ParameterizedTest
    @ValueSource(strings = {"name+tag@example.com", "name@sub.example.com.br", "pessoal@example.test", "name@xn--exemplo-9za.com"})
    void acceptsFullDomainsWithoutExternalDnsDependency(String email) {
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            var validator = factory.getValidator();
            assertTrue(validator.validate(new RegisterRequestDTO("Pessoa", email, "Senha123!")).isEmpty());
            assertTrue(validator.validate(new UpdateProfileDTO("Pessoa", email)).isEmpty());
        }
    }
    @Test void existingAccountLoginRemainsCompatible() {
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            assertTrue(factory.getValidator().validate(new LoginRequestDTO("name@oioi", "Senha123!")).isEmpty());
        }
    }
}
