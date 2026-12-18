package com.controlefinanceiro.api.domain.auth;

public final class EmailDomainPolicy {
    private EmailDomainPolicy() {}
    public static final String DOMAIN = "^[^\\s@]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,63}$";
}
