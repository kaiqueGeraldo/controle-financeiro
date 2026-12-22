import { renderHook, act } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useDailyRefresh } from "@/hooks/useDailyRefresh";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test("virada usa o consumidor atual uma vez e cancela o timer ao sair", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-01T03:05:58Z"));
  const first = vi.fn();
  const next = vi.fn();
  const hook = renderHook(({ owner, refresh }) => useDailyRefresh(owner, refresh),
    { initialProps: { owner: "owner", refresh: first } });
  act(() => vi.advanceTimersByTime(1999));
  hook.rerender({ owner: "owner", refresh: next });
  act(() => vi.advanceTimersByTime(1));
  window.dispatchEvent(new Event("focus"));
  expect(first).not.toHaveBeenCalled();
  expect(next).toHaveBeenCalledTimes(1);
  hook.rerender({ owner: "", refresh: next });
  act(() => vi.advanceTimersByTime(86_400_000));
  expect(next).toHaveBeenCalledTimes(1);
});

test("aba oculta reconcilia uma vez ao voltar, mesmo após vários dias", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-01T03:05:58Z"));
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  const refresh = vi.fn();
  renderHook(() => useDailyRefresh("owner", refresh));
  act(() => vi.advanceTimersByTime(2 * 86_400_000));
  expect(refresh).not.toHaveBeenCalled();
  visibility.mockReturnValue("visible");
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("focus"));
  expect(refresh).toHaveBeenCalledTimes(1);
});
