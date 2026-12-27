import { expect, it, vi } from "vitest";
import { IndexedDbStorage } from "@resume/storage";
import { useAppStore } from "./store";

const state = useAppStore.getState;

it("retains session drafts without claiming persistent storage when IndexedDB is blocked", async () => {
  vi.spyOn(IndexedDbStorage.prototype, "list").mockRejectedValue(new Error("Blocked"));
  await Promise.all([state().bootstrap(), state().bootstrap()]);
  expect(state().sessionOnly).toBe(true);
  await state().startBlank("ats");
  state().apply({ type: "setField", path: "name", value: "Lin" });
  expect(await state().saveNow()).toBe(false);
  await state().refreshLibrary();
  expect(state().resumes[0]?.title).toBe("Lin");
  expect(state().lastSaved).toBeNull();
});
