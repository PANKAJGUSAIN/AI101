// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useEmailCooldown } from "./useEmailCooldown";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("keeps the full cooldown per address and restarts it after resending", () => {
  vi.useFakeTimers();

  const { result, rerender } = renderHook(useEmailCooldown, { initialProps: "user@example.com" });

  act(() => result.current.startCooldown());
  expect(result.current.seconds).toBe(60);
  rerender("another@example.com");
  expect(result.current.seconds).toBe(0);
  act(() => { vi.advanceTimersByTime(59_000); });
  rerender("USER@example.com");
  expect(result.current.seconds).toBe(1);
  act(() => { vi.advanceTimersByTime(1000); });
  expect(result.current.seconds).toBe(0);
  act(() => result.current.startCooldown());
  expect(result.current.seconds).toBe(60);
});
