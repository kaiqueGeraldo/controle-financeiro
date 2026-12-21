package com.controlefinanceiro.api.infra;

import okhttp3.Interceptor;
import okhttp3.OkHttpClient;
import okhttp3.Protocol;

import java.time.Duration;
import java.util.List;

public final class ProviderHttpClient {
    private ProviderHttpClient() {}

    public static final Interceptor PREVENT_IMMEDIATE_RETRY = chain -> {
        var response = chain.proceed(chain.request());
        return response.code() == 503 ? response.newBuilder().removeHeader("Retry-After").build() : response;
    };

    public static OkHttpClient singleAttempt(Duration timeout) {
        return new OkHttpClient.Builder()
                .callTimeout(timeout)
                .retryOnConnectionFailure(false)
                .followRedirects(false)
                .followSslRedirects(false)
                // Avoid HTTP/2 coalesced follow-ups and OkHttp's immediate 503 retry.
                .protocols(List.of(Protocol.HTTP_1_1))
                .addNetworkInterceptor(PREVENT_IMMEDIATE_RETRY)
                .build();
    }
}
