package com.controlefinanceiro.api.infra.exception;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public record StandardError(
        Instant timestamp,
        Integer status,
        String error,
        String message,
        String path,
        Map<String, List<String>> fields,
        @JsonInclude(JsonInclude.Include.NON_NULL) String code
) {
    public StandardError(
            Instant timestamp,
            Integer status,
            String error,
            String message,
            String path) {
        this(timestamp, status, error, message, path, Map.of());
    }

    public StandardError(Instant timestamp, Integer status, String error, String message, String path,
                         Map<String, List<String>> fields) {
        this(timestamp, status, error, message, path, fields, null);
    }

    public StandardError {
        fields = fields == null ? Map.of() : Map.copyOf(fields);
    }
}
