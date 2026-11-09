import { Application } from "../core/CoreDetector";
import { ArchitectureReport } from "./ReportParser";
import { SnapshotStore } from "./SnapshotStore";
export type Phase =
  "idle" | "stale" | "queued" | "running" | "ready" | "error" | "cancelled";
export class AnalysisCoordinator {
  readonly snapshots = new SnapshotStore();
  application?: Application;
  phase: Phase = "idle";
  error?: string;
  lastSuccessful?: number;
  private timer?: NodeJS.Timeout;
  private active?: AbortController;
  private task?: Promise<void>;
  private disposed = false;
  constructor(
    private readonly analyze: (
      app: Application,
      signal: AbortSignal,
    ) => Promise<{
      report: ArchitectureReport;
      durationMs: number;
      sourceFingerprint: string;
    }>,
    private readonly changed: (diagnosticsOnly?: boolean) => void,
  ) {}
  setApplication(app: Application | undefined): void {
    this.invalidate();
    this.application = app;
    this.lastSuccessful = undefined;
    this.phase = "idle";
    this.changed();
  }
  invalidate(diagnosticsOnly = false): number {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.active?.abort();
    const n = this.snapshots.invalidate();
    this.phase = "stale";
    this.error = undefined;
    this.changed(diagnosticsOnly);
    return n;
  }
  request(delay = 0, scope: "all" | "diagnostics" = "all"): void {
    if (this.disposed || !this.application) return;
    const diagnosticsOnly = scope === "diagnostics";
    const generation = this.invalidate(diagnosticsOnly);
    const app = this.application;
    this.phase = "queued";
    this.changed(diagnosticsOnly);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.start(app, generation, diagnosticsOnly);
    }, delay);
  }
  private async start(app: Application, generation: number, diagnosticsOnly: boolean): Promise<void> {
    await this.task;
    if (
      this.disposed ||
      !this.snapshots.isCurrent(generation) ||
      this.application !== app
    )
      return;
    const controller = new AbortController();
    this.active = controller;
    this.phase = "running";
    this.changed(diagnosticsOnly);
    const task = (async () => {
      try {
        const result = await this.analyze(app, controller.signal);
        if (
          !controller.signal.aborted &&
          !this.disposed &&
          this.application === app
        ) {
          const snapshot = this.snapshots.publish(
            generation,
            app,
            result.report,
            result.durationMs,
            result.sourceFingerprint,
          );
          if (snapshot) {
            this.phase = "ready";
            if (result.report.complete)
              this.lastSuccessful = snapshot.finishedAt;
          }
        }
      } catch (e) {
        if (this.snapshots.isCurrent(generation) && !this.disposed) {
          this.phase = controller.signal.aborted ? "cancelled" : "error";
          this.error = e instanceof Error ? e.message : String(e);
        }
      } finally {
        if (this.active === controller) this.active = undefined;
        if (this.snapshots.isCurrent(generation) && !this.disposed)
          this.changed(diagnosticsOnly);
      }
    })();
    this.task = task;
    await task;
  }
  cancel(): void {
    this.invalidate();
    this.phase = "cancelled";
    this.changed();
  }
  dispose(): void {
    this.disposed = true;
    this.invalidate();
  }
}
