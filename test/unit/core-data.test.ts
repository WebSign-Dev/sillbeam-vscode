import { presentCoreDiagnoses } from "../../src/views/CoreDiagnosisPresentation";
import type { Uri, WorkspaceConfiguration } from "vscode";
import { configurationChange, diagnosisLocale, settings } from "../../src/configuration/Settings";
import assert from "node:assert/strict";
import { test } from "node:test";
import example from "../fixture/core-data/live.de.json";
import capabilities from "../fixture/core-data/capabilities.json";
import { supportsCore } from "../../src/core/CoreDetector";
import { parseCoreLive, selectLiveLocale, runArchitectureCheck } from "../../src/core/CoreData";
import { ProcessResult } from "../../src/core/CoreCliClient";

const result = (exitCode: number, body?: unknown, stderr = ""): ProcessResult => ({
  stdout: body === undefined ? "" : JSON.stringify(body),
  stderr,
  exitCode,
  durationMs: 7,
});

test("Live adapts the official example with localized findings and verified locations", () => {
  const report = parseCoreLive(result(1, example), "de");
  assert.equal(report.status, "violations");
  assert.equal(report.modules.length, 2);
  assert.equal(report.findings[0].message, example.diagnostics.findings[0].translations.de.message);
  assert.equal(report.findings[0].context.file, example.diagnostics.findings[0].location.path);
  assert.deepEqual(report.coreData, example);
});

test("Live distinguishes the architecture verdict from export completeness", () => {
  const partial = {
    ...example,
    export: { status: "partial" },
    completeness: { ...example.completeness, references: "partial" },
  };
  assert.equal(parseCoreLive(result(3, partial), "de").complete, true);
  assert.throws(() => parseCoreLive(result(1, partial), "de"), /exit/i);
  const unavailable = { ...partial, analysis: { status: "unavailable", valid: false, complete: false } };
  assert.equal(parseCoreLive(result(2, unavailable), "de").complete, false);
  const valid = {
    ...example,
    analysis: { status: "valid", valid: true, complete: true },
    diagnostics: { findings: [], diagnoses: [] },
    summary: { ...example.summary, finding_count: 0, diagnosis_count: 0 },
  };
  assert.equal(parseCoreLive(result(0, valid), "de").valid, true);
  assert.throws(() => parseCoreLive(result(4, valid, "PRIVATE_TEST_VALUE"), "de"), {
    message: "Core Live failed (exit 4)",
  });
});

test("Live rejects schema violations in sections outside the legacy projection", () => {
  assert.throws(() => parseCoreLive(result(1, { ...example, references: {} }), "de"), /schema/i);
  assert.throws(() => parseCoreLive(result(1, example), "en"), /locale/i);
  assert.throws(() => parseCoreLive(result(1, { ...example, summary: { ...example.summary, diagnosis_count: 0 } }), "de"), /count/i);
});

test("capabilities select an advertised locale and require Live v1", () => {
  assert.equal(selectLiveLocale(result(0, capabilities), "de-DE"), "de");
  assert.equal(selectLiveLocale(result(0, capabilities), "fr"), "en");
  const unsupported = {
    ...capabilities,
    profiles: { live: { ...capabilities.profiles.live, schema_versions: [2], default_schema_version: 2 } },
  };
  assert.throws(() => selectLiveLocale(result(0, unsupported), "de"), /Live.*v1/i);
});

test("only the designated Core development branch is eligible for the probe", () => {
  assert.equal(supportsCore("dev-v0.4.x"), true);
  assert.equal(supportsCore("dev-dev-v0.4.x"), true);
  for (const version of ["dev-main", "dev-v0.5.x", "0.4.0-beta"])
    assert.equal(supportsCore(version), false);
});

test("the development branch uses advertised Live support and never falls back", async () => {
  const commands: string[][] = [];
  await assert.rejects(runArchitectureCheck("dev-dev-v0.4.x", "de-DE", async (args) => {
    commands.push([...args]);
    return commands.length === 1 ? result(0, capabilities) : result(4, undefined, "API failed");
  }), { message: "Core Live failed (exit 4)" });
  assert.deepEqual(commands, [
    ["sillbeam:api:capabilities", "--format=json"],
    ["sillbeam:api", "--profile=live", "--locale=de", "--schema-version=1"],
  ]);
});

test("0.3 keeps the direct diagnostic path without booting Symfony for a probe", async () => {
  const legacy = {
    schema_version: 1,
    status: "valid",
    valid: true,
    complete: true,
    findings: [],
    modules: [],
    projects: [],
  };
  const checked = await runArchitectureCheck("v0.3.0", "de", async (args) => {
    assert.deepEqual(args, ["sillbeam:architecture", "--format=json"]);
    return result(0, legacy);
  });
  assert.deepEqual(checked.report, legacy);
});

test("API candidates stop on missing or malformed capabilities", async () => {
  const missing = result(1, undefined, 'Command "sillbeam:api:capabilities" is not defined.');
  for (const [response, error] of [[missing, /capabilities/i], [result(0, {}), /schema/i]] as const) {
    await assert.rejects(runArchitectureCheck("0.4.0", "de", async (args) => {
      assert.deepEqual(args, ["sillbeam:api:capabilities", "--format=json"]);
      return response;
    }), error);
  }
});

test("CLI failures keep stdout and stderr out of application errors", async () => {
  const output = {
    stdout: "PRIVATE_STDOUT_VALUE",
    stderr: "PRIVATE_STDERR_VALUE",
    exitCode: 1,
    durationMs: 1,
  };
  await assert.rejects(runArchitectureCheck("v0.3.0", "en", async () => output), {
    message: "Invalid Core Architecture JSON (exit 1)",
  });
  assert.throws(() => selectLiveLocale(output, "en"), {
    message: "Core capabilities failed (exit 1)",
  });
  assert.throws(() => parseCoreLive(output, "en"), {
    message: "Invalid Core Live JSON (exit 1)",
  });
});

test("a Core impact repeated as a caution is shown once and missing locations stay unlinked", () => {
  const live = structuredClone(example);
  const group = live.diagnostics.diagnoses[0];
  const text = group.translations.de;
  Object.assign(text, { caution: text.impact });
  Object.assign(live.diagnostics.findings[0], { location: null });
  const data = parseCoreLive(result(1, live), "de").coreData!;
  const [shown] = presentCoreDiagnoses(data);
  assert.equal(shown.caution, text.impact);
  assert.equal(shown.impact, undefined);
  assert.equal(shown.findings[0].location, undefined);
});

test("presentation keeps Core metadata and selects the first resolution with steps in the exported locale", () => {
  const live = structuredClone(example);
  const diagnosis = live.diagnostics.diagnoses[0];
  const selected = {
    id: "selected",
    kind: "option",
    files: ["src/Module.php"],
    configuration: ["sillbeam.modules"],
    translations: { de: { steps: ["Erster Schritt", "Zweiter Schritt"] } },
  };
  Object.assign(diagnosis, { resolutions: [
    { ...selected, id: "english-only", translations: { en: { steps: ["English step"] } } },
    { ...selected, id: "empty", translations: { de: { steps: [] } } },
    selected,
    { ...selected, id: "later", kind: "technical" },
  ] });
  const data = parseCoreLive(result(1, live), "de").coreData!;
  const [shown] = presentCoreDiagnoses(data);
  assert.deepEqual(shown.resolution, {
    id: selected.id,
    kind: selected.kind,
    files: selected.files,
    configuration: selected.configuration,
    steps: selected.translations.de.steps,
  });
  for (const key of ["id", "basis", "severity", "descriptors"] as const)
    assert.deepEqual(shown[key], diagnosis[key]);
  assert.deepEqual(shown.ruleCodes, diagnosis.rule_codes);
  assert.equal(shown.locale, "de");
  assert.equal(shown.category, diagnosis.translations.de.category);
  assert.deepEqual(shown.files, [
    ...selected.files,
    ...Object.values(diagnosis.descriptors),
  ]);
  data.diagnostics.diagnoses[0].resolutions = [];
  const [withoutSteps] = presentCoreDiagnoses(data);
  assert.equal(withoutSteps.resolution, undefined);
  assert.deepEqual(withoutSteps.files, Object.values(diagnosis.descriptors));
  assert.deepEqual(withoutSteps.findings, shown.findings);
});

test("auto follows the editor, de and en override it, and unsupported locales use the Core default", async () => {
  for (const [configured, editor, expected] of [
    [undefined, "de-DE", "de"],
    ["auto", "fr", "en"],
    ["de", "en", "de"],
    ["en", "de", "en"],
    ["invalid", "de", "de"],
  ] as const) {
    const config = {
      get: (key: string, fallback: unknown) => key === "language" ? configured ?? fallback : fallback,
    } as WorkspaceConfiguration;
    await assert.rejects(runArchitectureCheck("0.4.0", diagnosisLocale(settings(config).language, editor), async (args) => {
      if (args[0] === "sillbeam:api:capabilities") return result(0, capabilities);
      assert.ok(args.includes(`--locale=${expected}`));
      return result(4, undefined, "end of probe");
    }), { message: "Core Live failed (exit 4)" });
  }
});

test("configuration changes route scoped language changes separately from reloads", () => {
  const root = {} as Uri;
  const changed = (...keys: string[]) => ({
    affectsConfiguration: (key: string, scope?: Uri) =>
      keys.includes(key) && (key !== "sillbeam.language" || scope === root),
  });
  assert.equal(configurationChange(changed("sillbeam.language"), root), "language");
  assert.equal(configurationChange(changed("sillbeam.language")), undefined);
  assert.equal(configurationChange(changed("sillbeam.language"), {} as Uri), undefined);
  assert.equal(configurationChange(changed("sillbeam.language", "sillbeam.timeoutMs"), root), "reload");
  assert.equal(configurationChange(changed("sillbeam.applicationRoot"), root), "reload");
  assert.equal(configurationChange(changed("editor.fontSize"), root), undefined);
});
