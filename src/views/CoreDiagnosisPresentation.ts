import { coreTranslation, type CoreLiveDocument } from "../core/CoreData";

export interface DiagnosisPresentation {
  title: string;
  modules: string[];
  problem?: string;
  impact?: string;
  caution?: string | null;
  resolutions: string[][];
  findings: {
    index: number;
    message: string;
    location?: { path: string; line: number };
    detail?: { problem?: string; impact?: string; caution: boolean };
  }[];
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
        index,
        message: coreTranslation(finding.translations, locale)?.message ?? finding.message,
        location: finding.location ?? undefined,
        detail: detail && detailText && {
          problem: detailText.problem === text?.problem ? undefined : detailText.problem,
          impact: detailText.impact === text?.impact || detailText.impact === text?.caution
            ? undefined
            : detailText.impact,
          caution: detail.caution,
        },
      });
    }

    return {
      title: text?.title || diagnosis.rule_codes.join(", ") || diagnosis.id,
      modules: diagnosis.modules.map((identity) => {
        const id = moduleIds.get(identity);
        return id && ids.indexOf(id) === ids.lastIndexOf(id) ? id : identity;
      }),
      problem: text?.problem,
      impact: text?.impact,
      caution: text?.caution,
      resolutions: diagnosis.resolutions
        .map((resolution) => coreTranslation(resolution.translations, locale)?.steps ?? [])
        .filter((steps) => steps.length > 0),
      findings,
    };
  });
}
