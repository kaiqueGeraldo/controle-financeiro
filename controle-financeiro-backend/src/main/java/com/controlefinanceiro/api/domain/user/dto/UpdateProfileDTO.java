package com.controlefinanceiro.api.domain.user.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Pattern;
import static com.controlefinanceiro.api.domain.auth.EmailDomainPolicy.DOMAIN;
import jakarta.validation.constraints.NotBlank;

public record UpdateProfileDTO(
        @NotBlank(message = "O nome é obrigatório") String nome,
        @NotBlank(message = "O e-mail é obrigatório") @Email @Pattern(regexp = DOMAIN, message = "Informe um e-mail com domínio completo, como nome@exemplo.com") String email
) {
}
