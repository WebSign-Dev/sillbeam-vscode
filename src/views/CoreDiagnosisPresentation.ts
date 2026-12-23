import { coreTranslation, type CoreLiveDocument, type LiveResolution } from "../core/CoreData";

type LiveDiagnosis = CoreLiveDocument["diagnostics"]["diagnoses"][number];
type ResolutionPresentation = Omit<LiveResolution, "translations"> & { steps: string[] };

export interface DiagnosisPresentation {
  id: string;
  basis: LiveDiagnosis["basis"];
  category?: string;
  severity: LiveDiagnosis["severity"];
  ruleCodes: string[];
  moduleIdentities: string[];
  descriptors: LiveDiagnosis["descriptors"];
  files: string[];
  locale: string;
  title: string;
  modules: string[];
  problem?: string;
  impact?: string;
  caution?: string | null;
  resolution?: ResolutionPresentation;
  findings: {
    index: number;
    message: string;
    rule: string;
    severity: LiveDiagnosis["severity"];
    hint?: string | null;
    location?: NonNullable<CoreLiveDocument["diagnostics"]["findings"][number]["location"]>;
    detail?: { problem?: string; impact?: string; caution: boolean };
  }[];
}

function presentFinding(
  finding: CoreLiveDocument["diagnostics"]["findings"][number],
  locale: string,
): DiagnosisPresentation["findings"][number] {
  const translation = coreTranslation(finding.translations, locale);
  return {
    index: finding.index,
    message: translation?.message ?? finding.message,
    hint: translation?.hint,
    rule: finding.rule,
    severity: finding.severity,
    location: finding.location ?? undefined,
  };
}

export function presentUngroupedFindings(data: CoreLiveDocument) {
  const locale = data.i18n.included_locales[0];
  return data.diagnostics.findings.filter(({ diagnosis_id }) => diagnosis_id === null)
    .map((finding) => presentFinding(finding, locale));
}

export function presentCoreDiagnoses(data: CoreLiveDocument): DiagnosisPresentation[] {
  const locale = data.i18n.included_locales[0];
  const moduleIds = new Map(data.architecture.modules.map((module) => [module.class, module.id]));
  const ids = data.architecture.modules.map((module) => module.id);
  return data.diagnostics.diagnoses.map((diagnosis) => {
    const text = coreTranslation(diagnosis.translations, locale);
    const details = new Map(diagnosis.details.map((detail) => [detail.finding_index, detail]));
    const findings: DiagnosisPresentation["findings"] = [];
    for (const index of diagnosis.finding_indexes) {
      const finding = data.diagnostics.findings[index];
      if (finding?.diagnosis_id !== diagnosis.id) continue;
      const detail = details.get(index);
      const detailText = detail && coreTranslation(detail.translations, locale);
      findings.push({
        ...presentFinding(finding, locale),
        detail: detail && detailText && {
          problem: detailText.problem === text?.problem ? undefined : detailText.problem,
          impact: detailText.impact === text?.impact || detailText.impact === text?.caution
            ? undefined
            : detailText.impact,
          caution: detail.caution,
        },
      });
    }

    let resolution: ResolutionPresentation | undefined;
    for (const { translations, ...metadata } of diagnosis.resolutions) {
      const steps = translations[locale]?.steps;
      if (!steps?.some((step) => step.trim())) continue;
      resolution = { ...metadata, steps };
      break;
    }

    return {
      id: diagnosis.id,
      basis: diagnosis.basis,
      category: text?.category,
      severity: diagnosis.severity,
      ruleCodes: diagnosis.rule_codes,
      moduleIdentities: diagnosis.modules,
      descriptors: diagnosis.descriptors,
      files: [...new Set([...(resolution?.files ?? []), ...Object.values(diagnosis.descriptors)])],
      locale,
      title: text?.title || diagnosis.rule_codes.join(", ") || diagnosis.id,
      modules: diagnosis.modules.map((identity) => {
        const id = moduleIds.get(identity);
        return id && ids.indexOf(id) === ids.lastIndexOf(id) ? id : identity;
      }),
      problem: text?.problem,
      impact: text?.impact === text?.caution ? undefined : text?.impact,
      caution: text?.caution,
      resolution,
      findings,
    };
  });
}
