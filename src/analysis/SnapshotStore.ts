import { Application } from "../core/CoreDetector";
import { ArchitectureReport } from "./ReportParser";
export interface Snapshot {
  readonly sourceFingerprint: string;
  generation: number;
  application: Application;
  report: ArchitectureReport;
  durationMs: number;
  finishedAt: number;
}
export class SnapshotStore {
  private generation = 0;
  current?: Snapshot;
  invalidate(): number {
    this.current = undefined;
    return ++this.generation;
  }
  isCurrent(generation: number): boolean {
    return generation === this.generation;
  }
  publish(
    generation: number,
    application: Application,
    report: ArchitectureReport,
    durationMs: number,
    sourceFingerprint: string,
  ): Snapshot | undefined {
    if (!this.isCurrent(generation)) return;
    return (this.current = {
      generation,
      sourceFingerprint,
      application,
      report,
      durationMs,
      finishedAt: Date.now(),
    });
  }
}
