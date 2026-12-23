import type { CoreLiveDocument } from "../core/CoreData";
import Ajv2020 from "ajv/dist/2020";
import architectureSchema from "../../docs/reference/architecture-report.schema.json";
import doctorSchema from "../../docs/reference/doctor-report.schema.json";
export interface Finding {
  rule: string;
  message: string;
  context: Record<string, string | number | null>;
  severity: "error" | "fatal";
}
export interface Module {
  id: string;
  class: string;
  descriptor: string;
  directory: string;
  project: string | null;
  scope: string;
}
export interface ArchitectureReport {
  schema_version: 1;
  status: "valid" | "violations" | "unavailable";
  valid: boolean;
  complete: boolean;
  findings: Finding[];
  modules: Module[];
  projects: Record<string, unknown>[];
  coreData?: CoreLiveDocument;
}
type DoctorStatus = "verified" | "action required" | "not verified";
export interface DoctorReport {
  schema_version: 1;
  status: DoctorStatus;
  exit_code: 0 | 1 | 2;
  summary: Record<DoctorStatus, number>;
  checks: { id: string; status: DoctorStatus; description: string; detail: string }[];
  errors: { code: string; message: string }[];
}
const ajv = new Ajv2020({ allErrors: true, strict: false });
const architecture = ajv.compile(architectureSchema);
const doctor = ajv.compile(doctorSchema);
function parseJson(text: string, label: string, exitCode: number): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Invalid Core ${label} JSON (exit ${exitCode})`);
  }
}
export function parseArchitecture(
  text: string,
  exitCode: number,
): ArchitectureReport {
  const value = parseJson(text, "Architecture", exitCode);
  if (!architecture(value))
    throw new Error(
      `Invalid architecture schema: ${ajv.errorsText(architecture.errors)}`,
    );
  const r = value as unknown as ArchitectureReport;
  const expected = r.status === "valid" ? 0 : r.status === "violations" ? 1 : 2;
  if (
    exitCode !== expected ||
    r.valid !== (r.status === "valid") ||
    r.complete !== (r.status !== "unavailable") ||
    (r.valid && r.findings.length > 0)
  )
    throw new Error("Architecture status, completeness and exit code disagree");
  if ((r.complete && r.findings.some(({ severity }) => severity === "fatal")) ||
      (r.status === "violations" && r.findings.length === 0))
    throw new Error("Architecture verdict disagrees with its findings");
  return r;
}
export function parseDoctor(text: string, exitCode: number): DoctorReport {
  const value = parseJson(text, "Doctor", exitCode);
  if (!doctor(value))
    throw new Error(`Invalid Doctor schema: ${ajv.errorsText(doctor.errors)}`);
  const report = value as unknown as DoctorReport;
  const counts: DoctorReport["summary"] = {
    verified: 0,
    "action required": 0,
    "not verified": 0,
  };
  for (const check of report.checks) counts[check.status]++;
  if (report.summary.verified !== counts.verified ||
      report.summary["action required"] !== counts["action required"] ||
      report.summary["not verified"] !== counts["not verified"])
    throw new Error("Doctor summary counts do not match its checks");
  if (!report.checks.length && !report.errors.length)
    throw new Error("Doctor report contains no checks or command errors");
  const status: DoctorStatus = report.errors.length || counts["not verified"]
    ? "not verified" : counts["action required"] ? "action required" : "verified";
  const expectedExit = status === "not verified" ? 2 : status === "action required" ? 1 : 0;
  if (report.status !== status || report.exit_code !== expectedExit || exitCode !== expectedExit)
    throw new Error("Doctor status and exit codes disagree with its checks");
  return report;
}
