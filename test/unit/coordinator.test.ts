import { test } from "node:test";
import assert from "node:assert/strict";
import { AnalysisCoordinator } from "../../src/analysis/AnalysisCoordinator";
import { parseArchitecture } from "../../src/analysis/ReportParser";
const app = { root: "/a", version: "0.3.0" };
const report = parseArchitecture(
  '{"schema_version":1,"status":"valid","valid":true,"complete":true,"findings":[],"modules":[],"projects":[]}',
  0,
);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
test("rapid changes collapse, stale reports cannot publish, cancel never overlaps runs", async () => {
  let calls = 0;
  let active = 0;
  let max = 0;
  const c = new AnalysisCoordinator(
    async () => {
      calls++;
      active++;
      max = Math.max(max, active);
      await pause(30);
      active--;
      return { report, durationMs: 30, sourceFingerprint: "evidence" };
    },
    () => {},
  );
  c.setApplication(app);
  for (let i = 0; i < 20; i++) c.request(10);
  await pause(60);
  assert.equal(calls, 1);
  assert.ok(c.snapshots.current);
  c.request();
  await pause(5);
  c.request();
  await pause(10);
  assert.equal(c.snapshots.current, undefined);
  await pause(85);
  assert.equal(max, 1);
  assert.ok(c.snapshots.current);
  c.request();
  await pause(5);
  c.cancel();
  await pause(40);
  assert.equal(c.snapshots.current, undefined);
  c.dispose();
});
test("application switch discards pending result and dispose never publishes", async () => {
  const c = new AnalysisCoordinator(
    async () => {
      await pause(25);
      return { report, durationMs: 25, sourceFingerprint: "evidence" };
    },
    () => {},
  );
  c.setApplication(app);
  c.request();
  await pause(5);
  c.setApplication({ root: "/b", version: "0.3.0" });
  await pause(35);
  assert.equal(c.snapshots.current, undefined);
  c.dispose();
});

test("a diagnosis refresh cancels the old locale and keeps the selected application", { timeout: 1000 }, async () => {
  let language = "en";
  let finishOld!: () => void;
  let startOld!: (signal: AbortSignal) => void;
  const oldStarted = new Promise<AbortSignal>((resolve) => { startOld = resolve; });
  const oldGate = new Promise<void>((resolve) => { finishOld = resolve; });
  let finishNew!: () => void;
  let startNew!: () => void;
  let complete!: () => void;
  const newStarted = new Promise<void>((resolve) => { startNew = resolve; });
  const completed = new Promise<void>((resolve) => { complete = resolve; });
  const newGate = new Promise<void>((resolve) => { finishNew = resolve; });
  const refreshScopes: (boolean | undefined)[] = [];
  const c = new AnalysisCoordinator(
    async (_app, signal) => {
      const captured = language;
      if (captured === "en") {
        startOld(signal);
        await oldGate;
      } else {
        startNew();
        await newGate;
      }
      return { report, durationMs: 0, sourceFingerprint: captured };
    },
    (diagnosticsOnly) => {
      refreshScopes.push(diagnosticsOnly);
      if (c.phase === "ready") complete();
    },
  );
  const snapshotFingerprint = () => c.snapshots.current?.sourceFingerprint;
  c.setApplication(app);
  c.request();
  const oldSignal = await oldStarted;
  refreshScopes.length = 0;
  language = "de";
  c.request(0, "diagnostics");
  finishOld();
  try {
    assert.ok(oldSignal.aborted);
    await newStarted;
    assert.equal(c.application, app);
    assert.ok(c.snapshots.current === undefined);
  } finally {
    finishNew();
  }
  await completed;
  assert.equal(snapshotFingerprint(), "de");
  assert.ok(refreshScopes.length > 0 && refreshScopes.every(Boolean));
  c.dispose();
});
