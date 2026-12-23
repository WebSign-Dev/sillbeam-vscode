import { prepareComposerFixture } from "./composer-fixture.mjs";

for (const name of ["backend", "app"]) {
  await prepareComposerFixture({
    name,
    version: "0.3.0",
    revision: "5a6694c5a06fb78adc08ab61215922e953a9368d",
    cache: process.env.SILLBEAM_VENDOR_CACHE,
  });
}
