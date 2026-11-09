import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import type { ValidateFunction } from "ajv";
import capabilitiesSchema from "../../docs/reference/core-data/core-data-capabilities.v1.schema.json";
import commonSchema from "../../docs/reference/core-data/core-data-common.v1.schema.json";
import liveSchema from "../../docs/reference/core-data/core-data-live.v1.schema.json";
import {
  parseArchitecture,
  type ArchitectureReport,
  type Finding,
} from "../analysis/ReportParser";
import type { ProcessResult } from "./CoreCliClient";

type DomainStatus = "complete" | "partial" | "unavailable" | "not_collected";
interface Capabilities {
  available_locales: string[];
  default_locale: string;
  profiles: {
    live: {
      schema_versions: number[];
      supports_locale_selection: boolean;
      domains: string[];
    };
  };
}
interface LiveFinding extends Finding {
  index: number;
  diagnosis_id: string | null;
  location: { path: string; line: number; column: number | null } | null;
  translations: Record<string, { message: string; hint: string | null }>;
}
export interface LiveResolution {
  id: string;
  kind: "technical" | "option";
  files: string[];
  configuration: string[];
  translations: Record<string, { steps: string[] }>;
}
interface LiveDiagnosis {
  id: string;
  basis: "finding" | "declared_cycle" | "declared_dependency" | "observed_reference" |
    "disabled_module" | "duplicate_module_key" | "duplicate_project_id" | "host_assignment";
  severity: Finding["severity"];
  rule_codes: string[];
  finding_indexes: number[];
  modules: string[];
  descriptors: Record<string, string>;
  details: {
    finding_index: number;
    caution: boolean;
    translations: Record<string, { problem: string; impact: string }>;
  }[];
  translations: Record<string, {
    title: string;
    category: string;
    problem: string;
    impact: string;
    caution: string | null;
  }>;
  resolutions: LiveResolution[];
}
export interface CoreLiveDocument {
  schema_version: 1;
  analysis: Pick<ArchitectureReport, "status" | "valid" | "complete">;
  export: { status: "complete" | "partial" | "unavailable" };
  completeness: Record<"architecture" | "diagnostics" | "references", DomainStatus>;
  summary: Record<
    "module_count" | "project_count" | "finding_count" | "diagnosis_count" |
    "module_reference_count" | "application_reference_count",
    number
  >;
  architecture: Pick<ArchitectureReport, "modules" | "projects">;
  diagnostics: { findings: LiveFinding[]; diagnoses: LiveDiagnosis[] };
  references: { module: Record<string, unknown>[]; application: Record<string, unknown>[] };
  i18n: {
    available_locales: string[];
    included_locales: string[];
    requested_locale: string | null;
  };
}

const ajv = new Ajv2020({ strict: false });
addFormats(ajv);
ajv.addSchema(commonSchema);
const validateCapabilities = ajv.compile<Capabilities>(capabilitiesSchema);
const validateLive = ajv.compile<CoreLiveDocument>(liveSchema);

function readDocument<T>(label: string, result: ProcessResult, validate: ValidateFunction<T>): T {
  let value: unknown;
  try {
    value = JSON.parse(result.stdout);
  } catch {
    throw new Error(`Invalid ${label} JSON (exit ${result.exitCode})${stderrDetail(result)}`);
  }
  if (!validate(value))
    throw new Error(`Invalid ${label} schema: ${ajv.errorsText(validate.errors)}`);
  return value;
}

function stderrDetail(result: ProcessResult): string {
  const detail = result.stderr.trim().slice(0, 2000);
  return detail ? `: ${detail}` : "";
}

export function selectLiveLocale(result: ProcessResult, language: string): string {
  if (result.exitCode !== 0)
    throw new Error(`Core capabilities failed (exit ${result.exitCode})${stderrDetail(result)}`);
  const { profiles: { live }, available_locales, default_locale } =
    readDocument("Core capabilities", result, validateCapabilities);
  if (
    !live.schema_versions.includes(1) ||
    !live.supports_locale_selection ||
    !["architecture", "diagnostics", "references"].every((domain) => live.domains.includes(domain))
  )
    throw new Error("Core capabilities do not support Live v1 with locale selection and the required domains");
  if (!available_locales.includes(default_locale))
    throw new Error("Core capabilities default locale is not available");
  const normalized = language.toLowerCase();
  return available_locales.find((locale) => locale.toLowerCase() === normalized) ??
    available_locales.find((locale) => locale.toLowerCase() === normalized.split("-")[0]) ??
    default_locale;
}

/** Live normally resolves fallbacks inside Core. Also accept English when supplied. */
export function coreTranslation<T>(translations: Record<string, T>, locale: string): T | undefined {
  return Object.hasOwn(translations, locale) ? translations[locale] : translations.en;
}

export function parseCoreLive(result: ProcessResult, locale: string): ArchitectureReport {
  if (![0, 1, 2, 3].includes(result.exitCode))
    throw new Error(`Core Live failed (exit ${result.exitCode})${stderrDetail(result)}`);
  const coreData = readDocument("Core Live", result, validateLive);
  const { analysis, export: exported, architecture, diagnostics, summary, references, i18n } = coreData;
  const expected =
    analysis.status === "unavailable" ? 2
      : exported.status === "partial" ? 3
      : analysis.status === "violations" ? 1 : 0;
  if (result.exitCode !== expected || (analysis.complete && exported.status === "unavailable"))
    throw new Error("Core Live analysis status, export status and exit code disagree");
  const domainsComplete = Object.values(coreData.completeness).every((state) => state === "complete");
  if ((exported.status === "complete" && (!domainsComplete || !analysis.complete)) ||
      (exported.status === "partial" && domainsComplete))
    throw new Error("Core Live export status and domain completeness disagree");
  if (i18n.requested_locale !== locale || i18n.included_locales.length !== 1 ||
      i18n.included_locales[0] !== locale || !i18n.available_locales.includes(locale))
    throw new Error("Core Live response locale does not match the requested locale");
  if (
    summary.module_count !== architecture.modules.length ||
    summary.project_count !== architecture.projects.length ||
    summary.finding_count !== diagnostics.findings.length ||
    summary.diagnosis_count !== diagnostics.diagnoses.length ||
    summary.module_reference_count !== references.module.length ||
    summary.application_reference_count !== references.application.length
  )
    throw new Error("Core Live summary counts do not match the exported data");

  const findings = diagnostics.findings.map((finding, index): Finding => {
    if (finding.index !== index) throw new Error("Core Live finding index does not match its position");
    const context = { ...finding.context };
    // Existing location consumers use the context keys. Only map verified Live locations.
    delete context.file;
    delete context.line;
    if (finding.location) {
      context.file = finding.location.path;
      context.line = finding.location.line;
    }
    const translation = coreTranslation(finding.translations, locale);
    if (translation?.hint) context.suggestion = translation.hint;
    return {
      rule: finding.rule,
      severity: finding.severity,
      message: translation?.message ?? finding.message,
      context,
    };
  });
  return { schema_version: 1, ...analysis, ...architecture, findings, coreData };
}

export function usesLiveDiagnostics(version: string): boolean {
  return !/^v?0\.3\./.test(version);
}

export async function runArchitectureCheck(
  version: string,
  language: string,
  run: (args: readonly string[]) => Promise<ProcessResult>,
): Promise<{ report: ArchitectureReport; durationMs: number }> {
  // An unknown command can boot Symfony on Core 0.3, before its diagnostic bypass.
  if (!usesLiveDiagnostics(version)) {
    const legacy = await run(["sillbeam:architecture", "--format=json"]);
    try {
      return { report: parseArchitecture(legacy.stdout, legacy.exitCode), durationMs: legacy.durationMs };
    } catch (error) {
      throw new Error(`${String(error)}\n${legacy.stderr.slice(0, 2000)}`);
    }
  }
  const capabilities = await run(["sillbeam:api:capabilities", "--format=json"]);
  const locale = selectLiveLocale(capabilities, language);
  const live = await run([
    "sillbeam:api",
    "--profile=live",
    `--locale=${locale}`,
    "--schema-version=1",
  ]);
  return { report: parseCoreLive(live, locale), durationMs: live.durationMs };
}
