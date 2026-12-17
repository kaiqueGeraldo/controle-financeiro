import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

const configuredTimeout = Number(process.env.BFF_TIMEOUT_MS ?? "10000");
const BFF_TIMEOUT_MS =
  Number.isFinite(configuredTimeout) && configuredTimeout > 0
    ? configuredTimeout
    : 10000;

type RouteContext = {
  params: Promise<{ path: string[] }> | { path: string[] };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isConnectionFailure(error: unknown): boolean {
  if (!isRecord(error)) return false;
  const message = typeof error.message === "string" ? error.message : "";
  const code = typeof error.code === "string" ? error.code : "";
  return (
    error instanceof TypeError ||
    code === "ECONNREFUSED" ||
    message.toLowerCase().includes("fetch failed")
  );
}

// The BFF owns response caching. Upstream cookies and cache policies never
// cross this boundary, including for authentication and error responses.
const noStore = { "Cache-Control": "no-store" };

function forwardedResponseHeaders(response: Response): Headers {
  const headers = new Headers(noStore);
  for (const name of ["content-type", "content-disposition"]) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

function validProductionBase(base: string): boolean {
  if (!/^https:\/\/[^/]/i.test(base) || /[?#\\\s]/.test(base)) return false;
  try {
    const url = new URL(base);
    return !url.username && !url.password;
  } catch {
    return false;
  }
}

export async function proxyRequest(request: NextRequest, context: RouteContext) {
  // Previews remain closed until an independently reviewed isolated backend exists.
  // This does not compare URLs or claim to revoke older deployments.
  if (process.env.VERCEL_ENV === "preview") {
    return NextResponse.json(
      { message: "Operações indisponíveis neste ambiente de prévia." },
      { status: 503, headers: noStore },
    );
  }
  if (request.signal.aborted) {
    return new NextResponse(null, { status: 499, headers: noStore });
  }
  const timeoutController = new AbortController();
  let timedOut = false;
  const onClientAbort = () => timeoutController.abort(request.signal.reason);
  request.signal.addEventListener("abort", onClientAbort, { once: true });
  const timeoutId = setTimeout(() => {
    timedOut = true;
    timeoutController.abort(new DOMException("BFF upstream timeout", "TimeoutError"));
  }, BFF_TIMEOUT_MS);

  try {
    const resolvedParams = await context.params;
    const path = resolvedParams.path.join("/");
    const production = process.env.VERCEL_ENV === "production";
    const upstreamBase = (process.env.BACKEND_API_URL || (production ? "" : "http://localhost:8080"))
      .replace(/\/$/, "");
    const accessKey = production ? process.env.BFF_UPSTREAM_ACCESS_KEY : undefined;
    if (production && (!accessKey || !/^[0-9a-f]{64}$/.test(accessKey) ||
        !validProductionBase(upstreamBase))) {
      return NextResponse.json(
        { message: "Destino da API indisponível." },
        { status: 503, headers: noStore },
      );
    }
    const backendUrl = new URL(`${upstreamBase}/${path}${request.nextUrl.search}`);

    const cookieStore = await cookies();
    const token = cookieStore.get("token")?.value;
    const headers = new Headers();

    if (token) headers.set("authorization", `Bearer ${token}`);
    if (accessKey !== undefined) headers.set("x-cf-bff-access", accessKey);

    for (const name of ["content-type", "accept"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }

    const body =
      request.method !== "GET" && request.method !== "HEAD"
        ? await request.arrayBuffer()
        : undefined;

    const response = await fetch(backendUrl.href, {
      redirect: accessKey !== undefined ? "manual" : "follow",
      method: request.method,
      headers,
      body,
      cache: "no-store",
      signal: timeoutController.signal,
    });

    if (response.status === 204) {
      return new NextResponse(null, { status: 204, headers: noStore });
    }

    return new NextResponse(await response.arrayBuffer(), {
      status: response.status,
      headers: forwardedResponseHeaders(response),
    });
  } catch (error: unknown) {
    if (request.signal.aborted) {
      return new NextResponse(null, { status: 499, headers: noStore });
    }

    if (timedOut) {
      return NextResponse.json(
        { message: "A API demorou além do limite. Tente novamente." },
        { status: 504, headers: noStore },
      );
    }

    if (isConnectionFailure(error)) {
      return NextResponse.json(
        { message: "Servidor em manutenção ou a reiniciar. Aguarde um instante." },
        { status: 503, headers: noStore },
      );
    }

    console.error("Erro inesperado no BFF ao acessar a API.");
    return NextResponse.json(
      { message: "Erro interno no proxy (BFF)." },
      { status: 500, headers: noStore },
    );
  } finally {
    clearTimeout(timeoutId);
    request.signal.removeEventListener("abort", onClientAbort);
  }
}

export {
  proxyRequest as DELETE,
  proxyRequest as GET,
  proxyRequest as PATCH,
  proxyRequest as POST,
  proxyRequest as PUT,
};
