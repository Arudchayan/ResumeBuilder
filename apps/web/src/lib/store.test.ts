import { afterEach, expect, it, vi } from "vitest";
import { IndexedDbStorage } from "@resume/storage";
import { useAppStore } from "./store";

const state = useAppStore.getState;
const original = state();

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  useAppStore.setState(original);
});

it("finishes pending writes before switching and never saves a deleted placeholder", async () => {
  vi.useFakeTimers();
  const save = vi.spyOn(IndexedDbStorage.prototype, "save").mockResolvedValue();
  vi.spyOn(IndexedDbStorage.prototype, "list").mockResolvedValue([]);
  vi.spyOn(IndexedDbStorage.prototype, "delete").mockResolvedValue();
  await state().startBlank("ats");
  const id = state().history.present.id;
  state().apply({ type: "setField", path: "name", value: "Ada" });
  await state().startBlank("sidebar");
  expect(save.mock.calls[1]?.[0]).toMatchObject({ id, name: "Ada" });
  await state().deleteResume(state().history.present.id);
  await vi.runAllTimersAsync();
  expect(save).toHaveBeenCalledTimes(3);
});

it("never overwrites an existing document with its own backup", async () => {
  const save = vi.spyOn(IndexedDbStorage.prototype, "save").mockResolvedValue();
  vi.spyOn(IndexedDbStorage.prototype, "list").mockResolvedValue([]);
  const file = new File([JSON.stringify({ name: "Ada", id: "existing" })], "old.json");
  expect(await state().importJsonFile(file)).toBe(true);
  expect(save.mock.calls[0]?.[0]?.id).not.toBe("existing");
  expect(await state().importJsonFile(new File(["{}"], "wrong.json"))).toBe(false);
  expect(save).toHaveBeenCalledTimes(1);
});

it("keeps the active document on a failed save and allows retry", async () => {
  const save = vi.spyOn(IndexedDbStorage.prototype, "save")
    .mockRejectedValueOnce(new Error("Quota exceeded")).mockResolvedValue(undefined);
  state().apply({ type: "setField", path: "name", value: "Oliver" });
  await state().startBlank("ats");
  expect(state().history.present.name).toBe("Oliver");
  expect(state().dirty).toBe(true);
  expect(await state().saveNow()).toBe(true);
  expect(save).toHaveBeenCalledTimes(2);
});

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

it("undoing a skill removal preserves the previous addition", async () => {
  vi.useFakeTimers();
  vi.spyOn(IndexedDbStorage.prototype, "save").mockResolvedValue();
  state().apply({ type: "setField", path: "skills", value: ["UX", "SQL"] });
  state().apply({ type: "setField", path: "skills", value: ["SQL"] });
  state().undo();
  expect(state().history.present.skills).toEqual(["UX", "SQL"]);
  await state().saveNow();
});
