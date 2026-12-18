package com.controlefinanceiro.api.domain.account.dto;

import jakarta.validation.constraints.NotNull;

public record ArchiveAccountDTO(@NotNull Boolean archived) {}
