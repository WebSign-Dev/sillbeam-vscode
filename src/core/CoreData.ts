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
  metadata: { architecture_fingerprint: string | null; fingerprint_version: number | null };
  analysis: Pick<ArchitectureReport, "status" | "valid" | "complete">;
  export: { status: "complete" | "partial" | "unavailable" };
  completeness: Record<"architecture" | "diagnostics" | "references", DomainStatus>;
  summary: Record<
    "module_count" | "project_count" | "finding_count" | "diagnosis_count" |
    "module_reference_count" | "application_reference_count",
    number
  >;
  architecture: {
    modules: (ArchitectureReport["modules"][number] & {
      project_states: { project_class: string }[];
      declared_dependencies: string[];
      observed_dependencies: string[];
    })[];
    projects: (ArchitectureReport["projects"][number] & { class: string; modules: string[] | null })[];
  };
  diagnostics: { findings: LiveFinding[]; diagnoses: LiveDiagnosis[] };
  references: {
    module: { id: string; source_module: string; target_module: string; declared: boolean }[];
    application: { id: string; source_module: string }[];
  };
  errors: {
    code: string;
    domain: "architecture" | "diagnostics" | "references" | "graph" | "source_inventory" | "doctor" | "export";
    translations: Record<string, { message: string }>;
  }[];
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
    throw new Error(`Invalid ${label} JSON (exit ${result.exitCode})`);
  }
  if (!validate(value))
    throw new Error(`Invalid ${label} schema: ${ajv.errorsText(validate.errors)}`);
  return value;
}

export function selectLiveLocale(result: ProcessResult, language: string): string {
  if (result.exitCode !== 0)
    throw new Error(`Core capabilities failed (exit ${result.exitCode})`);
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

function validateLiveIdentities(document: CoreLiveDocument): void {
  const { modules, projects } = document.architecture;
  const projectClasses = new Set(projects.map((project) => project.class));
  const modulesByClass = new Map(modules.map((module) => [module.class, {
    observed: new Set(module.observed_dependencies),
    declared: new Set(module.declared_dependencies),
  }]));
  if (projectClasses.size !== projects.length || modulesByClass.size !== modules.length)
    throw new Error("Core Live architecture contains duplicate catalog classes");
  if (document.completeness.architecture === "complete" && (
    modules.some((module) =>
      (module.project !== null && !projectClasses.has(module.project)) ||
      module.project_states.some((state) => !projectClasses.has(state.project_class)),
    ) || projects.some((project) => project.modules?.some((member) => !modulesByClass.has(member)))
  ))
    throw new Error("Core Live project membership disagrees with the complete catalog");
  const { module: moduleReferences, application: applicationReferences } = document.references;
  for (const references of [moduleReferences, applicationReferences]) {
    if (new Set(references.map((reference) => reference.id)).size !== references.length)
      throw new Error("Core Live reference IDs are not unique");
  }
  if (moduleReferences.some((reference) => {
    const source = modulesByClass.get(reference.source_module);
    return !source || !modulesByClass.has(reference.target_module) ||
      !source.observed.has(reference.target_module) ||
      source.declared.has(reference.target_module) !== reference.declared;
  }) || applicationReferences.some((reference) => !modulesByClass.has(reference.source_module)))
    throw new Error("Core Live references disagree with the module catalog");
}

function validateLiveDiagnosisLinks(document: CoreLiveDocument): void {
  const { findings, diagnoses } = document.diagnostics;
  const complete = document.completeness.diagnostics === "complete";
  const diagnosesById = new Map(diagnoses.map((diagnosis) =>
    [diagnosis.id, new Set(diagnosis.finding_indexes)] as const,
  ));
  if (diagnosesById.size !== diagnoses.length)
    throw new Error("Core Live diagnosis IDs are not unique");

  for (const [index, finding] of findings.entries()) {
    if (finding.index !== index)
      throw new Error("Core Live finding index does not match its position");
    const linked = finding.diagnosis_id === null
      ? !complete : diagnosesById.get(finding.diagnosis_id)?.has(index);
    if (!linked)
      throw new Error("Core Live finding refers to a missing or inconsistent diagnosis");
  }

  for (const diagnosis of diagnoses) {
    const members = diagnosesById.get(diagnosis.id)!;
    if (!members.size) throw new Error("Core Live diagnosis has no findings");
    const ruleCodes = new Set<string>();
    let hasFatalFinding = false;
    for (const index of members) {
      const finding = findings[index];
      if (!finding || finding.diagnosis_id !== diagnosis.id)
        throw new Error("Core Live diagnosis refers to a missing or inconsistent finding");
      ruleCodes.add(finding.rule);
      hasFatalFinding ||= finding.severity === "fatal";
    }
    if (ruleCodes.size !== diagnosis.rule_codes.length ||
        diagnosis.rule_codes.some((rule) => !ruleCodes.has(rule)))
      throw new Error("Core Live diagnosis rule codes disagree with its findings");
    if ((diagnosis.severity === "fatal") !== hasFatalFinding)
      throw new Error("Core Live diagnosis severity disagrees with its findings");
    if (diagnosis.details.some((detail) => !members.has(detail.finding_index)))
      throw new Error("Core Live diagnosis has unrelated finding details");
  }
}

export function parseCoreLive(result: ProcessResult, locale: string): ArchitectureReport {
  if (![0, 1, 2, 3].includes(result.exitCode))
    throw new Error(`Core Live failed (exit ${result.exitCode})`);
  const coreData = readDocument("Core Live", result, validateLive);
  const { analysis, export: exported, architecture, diagnostics, summary, references, i18n } = coreData;
  const expected =
    analysis.status === "unavailable" ? 2
      : exported.status === "partial" ? 3
      : analysis.status === "violations" ? 1 : 0;
  if (result.exitCode !== expected || (analysis.complete && exported.status === "unavailable"))
    throw new Error("Core Live analysis status, export status and exit code disagree");
  const domains = Object.values(coreData.completeness);
  const domainsComplete = domains.every((state) => state === "complete");
  const hasEvidence = domains.some((state) => state === "complete" || state === "partial");
  if ((exported.status === "complete" && (!domainsComplete || !analysis.complete)) ||
      (exported.status === "partial" && (domainsComplete || !hasEvidence)) ||
      (exported.status === "unavailable" && hasEvidence))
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
  if ((analysis.valid && diagnostics.findings.length > 0) ||
      (analysis.complete && diagnostics.findings.some(({ severity }) => severity === "fatal")) ||
      (analysis.status === "violations" && coreData.completeness.diagnostics === "complete" &&
        diagnostics.findings.length === 0))
    throw new Error("Core Live architecture verdict disagrees with its findings");
  const { architecture_fingerprint, fingerprint_version } = coreData.metadata;
  if ((architecture_fingerprint === null) !== (fingerprint_version === null))
    throw new Error("Core Live fingerprint and fingerprint version disagree");
  validateLiveIdentities(coreData);
  validateLiveDiagnosisLinks(coreData);

  const findings = diagnostics.findings.map((finding): Finding => {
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
    return { report: parseArchitecture(legacy.stdout, legacy.exitCode), durationMs: legacy.durationMs };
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
