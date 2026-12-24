import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import standaloneCode from "ajv/dist/standalone/index.js";
import addFormats from "ajv-formats";

const schemas = new URL("../docs/reference/", import.meta.url);
const output = new URL("../dist/validators/", import.meta.url);
const schema = (name) => JSON.parse(readFileSync(new URL(name, schemas), "utf8"));
const compile = (ajv, outputName, validators) => {
  for (const [exportName, schemaName] of Object.entries(validators))
    ajv.addSchema(schema(schemaName), exportName);
  const exports = Object.fromEntries(Object.keys(validators).map((name) => [name, name]));
  writeFileSync(new URL(outputName, output), standaloneCode(ajv, exports));
};

mkdirSync(output, { recursive: true });
compile(new Ajv2020({ allErrors: true, strict: false, code: { source: true } }), "reports.cjs", {
  validateArchitecture: "architecture-report.schema.json",
  validateDoctor: "doctor-report.schema.json",
});

const live = new Ajv2020({ strict: false, code: { source: true } });
addFormats(live);
live.addSchema(schema("core-data/core-data-common.v1.schema.json"));
compile(live, "live.cjs", {
  validateCapabilities: "core-data/core-data-capabilities.v1.schema.json",
  validateLive: "core-data/core-data-live.v1.schema.json",
});

// The unbundled tests run below dist/. This mapping is excluded from the VSIX.
writeFileSync(new URL("../package.json", output), JSON.stringify({
  imports: {
    "#core-report-validators": "./validators/reports.cjs",
    "#core-live-validators": "./validators/live.cjs",
  },
}));
