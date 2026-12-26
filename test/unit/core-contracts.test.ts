import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parseArchitecture, parseDoctor } from "../../src/analysis/ReportParser";
import { parseCoreLive } from "../../src/core/CoreData";
import { presentCoreDiagnoses, presentUngroupedFindings } from "../../src/views/CoreDiagnosisPresentation";

const directory = path.resolve(__dirname, "../../../test/core-contracts");
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
type ContractManifest = {
  revision: string;
  cases: { profile: "legacy" | "live" | "doctor"; case: string; file: string; exit: number; accepted: boolean; sha256: string }[];
};
const readCase = (file: string) => JSON.parse(readFileSync(path.join(directory, file), "utf8"));
const parseLive = (document: ReturnType<typeof readCase>, exitCode: number) => parseCoreLive({
  stdout: JSON.stringify(document), stderr: "", exitCode, durationMs: 0,
}, document.i18n.requested_locale);

for (const reference of [
  {
    name: "historical", directory,
    hash: "00ae6f3f1804bb0f715cc762deb54d1bba0728334484f6cfee5051d7b8fa33d5",
    revision: "50d9f9be2508db6bb05dd65e619e241e2c08fc0f",
  },
  {
    name: "final", directory: path.join(directory, "final"),
    hash: "3f33d1157e416fa5717d7008d4834bf495e220056d40ebfa8db1127298a4128d",
    revision: "a23d178bb2887463936e365d0318d818160aa165",
  },
]) {
  const manifestBytes = readFileSync(path.join(reference.directory, "manifest.json"));
  const manifest: ContractManifest = JSON.parse(manifestBytes.toString("utf8"));
  test(`${reference.name} Core reference has the audited revision, hash and 22 cases`, () => {
    assert.equal(sha256(manifestBytes), reference.hash);
    assert.equal(manifest.revision, reference.revision);
    assert.equal(manifest.cases.length, 22);
    assert.equal(manifest.cases.filter(({ accepted }) => accepted).length, 15);
    assert.equal(new Set(manifest.cases.map(({ file }) => file)).size, 22);
  });
  for (const fixture of manifest.cases) {
    test(`${reference.name} Core reference ${fixture.profile}/${fixture.case} (exit ${fixture.exit})`, () => {
      const local = path.join(reference.directory, fixture.file);
      const bytes = readFileSync(existsSync(local) ? local : path.join(directory, fixture.file));
      assert.equal(sha256(bytes), fixture.sha256);
      const stdout = bytes.toString("utf8");
      const document = JSON.parse(stdout);
      const parse = (exit: number) => {
        if (fixture.profile === "legacy") return parseArchitecture(stdout, exit);
        if (fixture.profile === "doctor") return parseDoctor(stdout, exit);
        return parseCoreLive({ stdout, stderr: "", exitCode: exit, durationMs: 0 }, document.i18n.requested_locale);
      };
      if (fixture.accepted) {
        assert.equal(parse(fixture.exit).schema_version, 1);
        assert.throws(() => parse((fixture.exit + 1) % 4));
      } else {
        assert.throws(() => parse(fixture.exit));
      }
    });
  }
}

test("complete reports reject fatal findings and violations without findings", () => {
  const legacy = readCase("legacy-billing-orders-violation.json");
  legacy.findings[0].severity = "fatal";
  assert.throws(() => parseArchitecture(JSON.stringify(legacy), 1), /verdict/);
  legacy.findings = [];
  assert.throws(() => parseArchitecture(JSON.stringify(legacy), 1), /verdict/);

  const live = readCase("live-billing-orders-violation.json");
  live.diagnostics.findings[0].severity = "fatal";
  live.diagnostics.diagnoses[0].severity = "fatal";
  assert.throws(() => parseLive(live, 1), /verdict/);
  live.summary.finding_count = live.summary.diagnosis_count = 0;
  live.diagnostics = { findings: [], diagnoses: [] };
  assert.throws(() => parseLive(live, 1), /verdict/);
  live.export.status = "partial";
  live.completeness.diagnostics = "partial";
  assert.equal(parseLive(live, 3).status, "violations");
});

test("valid Live rejects findings even with matching analysis flags and exit", () => {
  const document = readCase("final/live-invalid-valid-with-finding.json");
  assert.deepEqual(document.analysis, { status: "valid", valid: true, complete: true });
  assert.throws(() => parseLive(document, 0), /verdict/);
});

test("partial Live retains findings without diagnoses and prioritizes exit 2", () => {
  const document = readCase("live-unavailable-with-finding.json");
  document.diagnostics.findings[0].diagnosis_id = null;
  document.diagnostics.diagnoses = [];
  document.summary.diagnosis_count = 0;
  const data = parseLive(document, 2).coreData!;
  const groups = presentCoreDiagnoses(data);
  assert.deepEqual(groups, []);
  assert.equal(presentUngroupedFindings(data)[0].index, 0);
  assert.throws(() => parseLive(document, 3), /exit/);
  document.diagnostics.findings[0].diagnosis_id = "missing-group";
  assert.throws(() => parseLive(document, 2), /diagnosis/);
});

test("partial Live validates emitted group membership, rules, details and severity", () => {
  for (const [invalid, error] of [
    [(d: ReturnType<typeof readCase>) => { d.diagnostics.findings[0].diagnosis_id = null; }, /missing.*finding/],
    [(d: ReturnType<typeof readCase>) => { d.diagnostics.diagnoses[0].finding_indexes = []; }, /inconsistent diagnosis/],
    [(d: ReturnType<typeof readCase>) => {
      d.diagnostics.findings[0].diagnosis_id = null;
      d.diagnostics.diagnoses[0].finding_indexes = [];
    }, /no findings/],
    [(d: ReturnType<typeof readCase>) => { d.diagnostics.diagnoses[0].finding_indexes = [0, 9]; }, /missing.*finding/],
    [(d: ReturnType<typeof readCase>) => { d.diagnostics.diagnoses[0].rule_codes = ["unrelated.rule"]; }, /rule codes/],
    [(d: ReturnType<typeof readCase>) => { d.diagnostics.diagnoses[0].details[0].finding_index = 9; }, /finding details/],
    [(d: ReturnType<typeof readCase>) => { d.diagnostics.diagnoses[0].severity = "error"; }, /severity/],
  ] as const) {
    const document = readCase("live-unavailable-with-finding.json");
    invalid(document);
    assert.throws(() => parseLive(document, 2), error);
  }
  const document = readCase("live-billing-orders-violation.json");
  document.export.status = "partial";
  document.completeness.diagnostics = "partial";
  document.diagnostics.diagnoses[0].severity = "fatal";
  assert.throws(() => parseLive(document, 3), /severity/);
});

test("Doctor keeps execution errors and counts duplicate checks individually", () => {
  const execution = readCase("doctor-empty-checks-usage.json");
  execution.errors[0].code = "doctor.execution";
  assert.deepEqual(parseDoctor(JSON.stringify(execution), 2), execution);
  const repeated = readCase("doctor-repeated-service-check.json");
  repeated.summary.verified--;
  assert.throws(() => parseDoctor(JSON.stringify(repeated), 2), /counts/);
});

test("Live reference targets and declaration flags agree with the catalog", () => {
  const document = readCase("live-billing-orders-violation.json");
  const reference = document.references.module[0];
  assert.ok(reference);
  reference.declared = true;
  assert.throws(() => parseLive(document, 1), /references.*module catalog/);
  reference.declared = false;
  reference.target_module = "Missing\\Module";
  assert.throws(() => parseLive(document, 1), /references.*module catalog/);
});
