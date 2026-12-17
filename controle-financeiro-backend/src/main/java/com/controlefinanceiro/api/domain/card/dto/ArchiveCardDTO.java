package com.controlefinanceiro.api.domain.card.dto;

import jakarta.validation.constraints.NotNull;

public record ArchiveCardDTO(@NotNull Boolean archived) {}
