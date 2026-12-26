// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useAutosave } from "./useAutosave";

it("still saves what is typed after a flush that had nothing to save", async () => {
  vi.useFakeTimers();
  const save = vi.fn(async () => {}), remember = vi.fn();
  const { result } = renderHook(() => useAutosave({ start: "a", kept: undefined, save, remember }));
  await act(async () => { expect(await result.current.flush()).toBe(true); });
  await act(async () => { result.current.change("b"); await vi.advanceTimersByTimeAsync(1000); });
  expect(save).toHaveBeenCalledWith("b");
  expect(result.current.state.at).toBe("saved");
  vi.useRealTimers();
});
