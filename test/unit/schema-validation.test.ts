import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { validateArchitecture, validateDoctor } from "#core-report-validators";
import { validateCapabilities, validateLive } from "#core-live-validators";
import architecture from "../../docs/reference/architecture-report.schema.json";
import doctor from "../../docs/reference/doctor-report.schema.json";
import capabilities from "../../docs/reference/core-data/core-data-capabilities.v1.schema.json";
import common from "../../docs/reference/core-data/core-data-common.v1.schema.json";
import live from "../../docs/reference/core-data/core-data-live.v1.schema.json";
import { formatSchemaErrors } from "../../src/validation/SchemaErrors";
import capabilitiesFixture from "../fixture/core-data/capabilities.json";

const contracts = path.resolve(__dirname, "../../../test/core-contracts");
const read = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

test("standalone Core validators preserve runtime compilation verdicts and schema errors", () => {
  const reports = new Ajv2020({ allErrors: true, strict: false });
  const coreData = new Ajv2020({ strict: false });
  addFormats(coreData);
  coreData.addSchema(common);
  const reportFixtures = (prefix: string) => [contracts, path.join(contracts, "final")].flatMap((dir) =>
    readdirSync(dir).filter((file) => file.startsWith(prefix)).map((file) => read(path.join(dir, file))),
  );
  const liveFixtures = reportFixtures("live-");
  const valid = read(path.join(contracts, "final", "live-valid-empty.json"));
  assert.ok(validateLive(valid));
  const formatFailures = [
    { ...valid, metadata: { ...valid.metadata, analysis_run_id: "not-a-uuid" } },
    { ...valid, metadata: { ...valid.metadata, analyzed_at: "2026-02-30T00:00:00Z" } },
  ];
  for (const invalid of formatFailures) {
    assert.equal(validateLive(invalid), false);
    assert.equal(validateLive.errors?.[0]?.keyword, "format");
  }
  const cases = [
    [reports, reports.compile(architecture), validateArchitecture, reportFixtures("legacy-")],
    [reports, reports.compile(doctor), validateDoctor, reportFixtures("doctor-")],
    [coreData, coreData.compile(capabilities), validateCapabilities, [capabilitiesFixture]],
    [coreData, coreData.compile(live), validateLive, [...liveFixtures, ...formatFailures]],
  ] as const;
  for (const [ajv, dynamic, standalone, fixtures] of cases) {
    for (const fixture of [{}, ...fixtures]) {
      assert.equal(standalone(fixture), dynamic(fixture));
      assert.deepEqual(standalone.errors, dynamic.errors);
      assert.equal(formatSchemaErrors(standalone.errors), ajv.errorsText(dynamic.errors));
    }
  }
});
