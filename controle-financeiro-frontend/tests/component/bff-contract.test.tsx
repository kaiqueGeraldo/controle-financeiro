import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { proxyRequest } from "@/app/api/[...path]/route";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
}));

function request(
  method = "GET",
  signal: AbortSignal = new AbortController().signal,
): NextRequest {
  return {
    method,
    signal,
    nextUrl: { search: "?year=2026" },
    headers: new Headers({ accept: "application/json" }),
    arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(0)),
  } as unknown as NextRequest;
}

const context = { params: Promise.resolve({ path: ["transactions", "export"] }) };

describe("contrato do BFF [AC-UI-006/007]", () => {
  beforeEach(() => {
    vi.mocked(cookies).mockResolvedValue({
      get: vi.fn().mockReturnValue({ value: "token-sintetico" }),
    } as never);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  test.each(["POST", "GET", "DELETE", "PATCH", "HEAD", "OPTIONS"])(
    "preview recusa %s antes de cookies, corpo ou qualquer upstream",
    async (method) => {
      vi.stubEnv("VERCEL_ENV", "preview");
      vi.stubEnv("BACKEND_API_URL", "https://outro-destino.example.test");
      vi.stubGlobal("fetch", vi.fn());
      vi.mocked(cookies).mockClear();
      const input = request(method);
      const response = await proxyRequest(input, context);
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.text()).not.toContain("outro-destino");
      expect(fetch).not.toHaveBeenCalled();
      expect(cookies).not.toHaveBeenCalled();
      expect(input.arrayBuffer).not.toHaveBeenCalled();
    },
  );

  test("somente o BFF de produção envia a credencial do upstream configurado", async () => {
    const privateKey = "a".repeat(64);
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("BACKEND_API_URL", "https://api.example.test");
    vi.stubEnv("BFF_UPSTREAM_ACCESS_KEY", privateKey);
    const upstream = vi.fn().mockResolvedValue(new Response(null, {
      status: 302,
      headers: { location: "https://outro.example.test" },
    }));
    vi.stubGlobal("fetch", upstream);
    const input = request();
    input.headers.set("x-cf-bff-access", "fornecido-pelo-cliente");

    const response = await proxyRequest(input, context);

    expect(upstream).toHaveBeenCalledExactlyOnceWith(
      "https://api.example.test/transactions/export?year=2026",
      expect.objectContaining({ redirect: "manual" }),
    );
    const headers = upstream.mock.calls[0][1].headers as Headers;
    expect(headers.get("x-cf-bff-access")).toBe(privateKey);
    expect(headers.get("authorization")).toBe("Bearer token-sintetico");
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.has("x-cf-bff-access")).toBe(false);
  });

  test("desenvolvimento nunca repassa a credencial de produção nem a do navegador", async () => {
    vi.stubEnv("VERCEL_ENV", "development");
    vi.stubEnv("BFF_UPSTREAM_ACCESS_KEY", "b".repeat(64));
    const upstream = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", upstream);
    const input = request();
    input.headers.set("x-cf-bff-access", "fornecido-pelo-cliente");

    await proxyRequest(input, context);

    const headers = upstream.mock.calls[0][1].headers as Headers;
    expect(headers.has("x-cf-bff-access")).toBe(false);
  });

  test.each([
    ["chave ausente", "https://api.example.test", undefined],
    ["chave ausente e HTTP", "http://api.example.test", undefined],
    ["chave vazia", "https://api.example.test", ""],
    ["chave inválida", "https://api.example.test", "x".repeat(64)],
    ["destino ausente", undefined, "c".repeat(64)],
    ["destino com barra extra", "https:///api.example.test", "c".repeat(64)],
    ["destino inválido", "https://", "c".repeat(64)],
    ["destino com credenciais", "https://nome:teste@api.example.test", "c".repeat(64)],
    ["destino com query", "https://api.example.test/?foo=1", "c".repeat(64)],
    ["destino com fragmento", "https://api.example.test/#rota", "c".repeat(64)],
  ])("produção recusa %s antes de ler cookies ou corpo", async (_, url, key) => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("BACKEND_API_URL", url);
    vi.stubEnv("BFF_UPSTREAM_ACCESS_KEY", key);
    vi.stubGlobal("fetch", vi.fn());
    vi.mocked(cookies).mockClear();
    const input = request("POST");

    const response = await proxyRequest(input, context);

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(fetch).not.toHaveBeenCalled();
    expect(cookies).not.toHaveBeenCalled();
    expect(input.arrayBuffer).not.toHaveBeenCalled();
  });

  test("configuração inválida de acesso ao upstream falha antes de consultar a API", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("BACKEND_API_URL", "http://api.example.test");
    vi.stubEnv("BFF_UPSTREAM_ACCESS_KEY", "c".repeat(64));
    vi.stubGlobal("fetch", vi.fn());

    expect((await proxyRequest(request(), context)).status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
  });

  test.each([200, 401, 403, 404, 409, 503])(
    "resposta %i mantém o corpo sem autorizar cache nem compartilhar cookies",
    async (status) => {
      const body = JSON.stringify({ status, message: "Resposta sintética" });
      const upstream = vi.fn().mockResolvedValue(new Response(body, {
        status,
        headers: {
          "content-type": "application/json",
          "cache-control": "public, max-age=600",
          "set-cookie": "upstream=valor-sintetico; Path=/",
          "cdn-cache-control": "max-age=600",
          "vercel-cdn-cache-control": "max-age=600",
        },
      }));
      vi.stubGlobal("fetch", upstream);
      const input = request();
      input.headers.set("cookie", "preferencia=sintetica");
      const response = await proxyRequest(input, context);
      const options = upstream.mock.calls[0][1] as RequestInit;
      const headers = new Headers(options.headers);
      expect(headers.has("cookie")).toBe(false);
      expect(headers.get("authorization")).toBe("Bearer token-sintetico");
      expect(options.cache).toBe("no-store");
      expect(response.status).toBe(status);
      expect(response.headers.get("content-type")).toBe("application/json");
      expect(response.headers.get("cache-control")).toBe("no-store");
      for (const name of ["set-cookie", "cdn-cache-control", "vercel-cdn-cache-control"]) {
        expect(response.headers.has(name)).toBe(false);
      }
      expect(await response.text()).toBe(body);
    },
  );

  test("falha inesperada não inclui detalhes da exceção na resposta ou no log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("mensagem-sintética");
    failure.name = "nome-sintético";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(failure));
    const response = await proxyRequest(request(), context);
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ message: "Erro interno no proxy (BFF)." });
    expect(log).toHaveBeenCalledExactlyOnceWith("Erro inesperado no BFF ao acessar a API.");
  });

  test("204 permanece sem corpo e sem content-type inventado", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));

    const response = await proxyRequest(request("DELETE"), context);

    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("");
    expect(response.headers.get("content-type")).toBeNull();
  });

  test.each(["POST", "GET"])("RVR24-01: %s repassa tokens decimais sem parsing", async method => {
    const body = '{"quantity":999999999999.99999999,"price":0E-8,"totalValue":1.00}';
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, {
      headers: { "content-type": "application/json" },
    })));
    const path = method === "POST" ? ["investments", "operation"] : ["financial-intents", "receipt"];
    const response = await proxyRequest(request(method), { params: Promise.resolve({ path }) });
    expect(await response.text()).toBe(body);
  });

  test("R04: request já cancelado não dispara escrita no backend", async () => {
    const client = new AbortController();
    client.abort(new DOMException("navegação anterior", "AbortError"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    const response = await proxyRequest(request("POST", client.signal), context);
    expect(response.status).toBe(499);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(fetch).not.toHaveBeenCalled();
  });

  test("arquivo binário preserva bytes, tipo e nome", async () => {
    const bytes = Uint8Array.from([0x50, 0x4b, 0x03, 0x04]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(bytes, {
          status: 200,
          headers: {
            "content-type":
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "content-disposition": "attachment; filename=extrato.xlsx",
          },
        }),
      ),
    );

    const response = await proxyRequest(request(), context);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename=extrato.xlsx",
    );
    expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual(
      Array.from(bytes),
    );
  });

  test("conexão recusada é 503 recuperável", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    const response = await proxyRequest(request(), context);

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({
      message: expect.stringContaining("manutenção"),
    });
  });

  test("status e problema JSON do backend atravessam o proxy sem reclassificação", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ status: 403, message: "Operação não permitida." }), {
          status: 403,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    const response = await proxyRequest(request(), context);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      status: 403,
      message: "Operação não permitida.",
    });
  });

  test("timeout upstream é 504 e cancelamento do cliente não vira 500", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((_url: string, init: RequestInit) => {
        return new Promise((_resolve, reject) => {
          if (init.signal?.aborted) {
            reject(init.signal.reason);
            return;
          }
          init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        });
      }),
    );

    const timeoutResponsePromise = proxyRequest(request(), context);
    await vi.advanceTimersByTimeAsync(10_000);
    const timeoutResponse = await timeoutResponsePromise;
    expect(timeoutResponse.status).toBe(504);
    expect(timeoutResponse.headers.get("cache-control")).toBe("no-store");

    const client = new AbortController();
    const cancelResponsePromise = proxyRequest(request("GET", client.signal), context);
    await Promise.resolve();
    client.abort(new DOMException("navegação", "AbortError"));
    const cancelResponse = await cancelResponsePromise;
    expect(cancelResponse.status).toBe(499);
    expect(cancelResponse.headers.get("cache-control")).toBe("no-store");
  });
});
