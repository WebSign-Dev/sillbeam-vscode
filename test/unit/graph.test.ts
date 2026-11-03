import { test } from "node:test";
import assert from "node:assert/strict";
import { validateSvg, graphExit } from "../../src/views/GraphView";
test("graph accepts diagnostic exports 0/1/2, distinguishes 3 and 4", () => {
  for (const c of [0, 1, 2]) assert.doesNotThrow(() => graphExit(c));
  assert.throws(() => graphExit(3), /selection/);
  assert.throws(() => graphExit(4), /output/);
  assert.throws(() => graphExit(5));
});
test("SVG disallows active or external content", () => {
  assert.doesNotThrow(() =>
    validateSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="2"/></svg>',
    ),
  );
  for (const fragment of [
    "<script>alert(1)</script>",
    "<foreignObject/>",
    '<image href="https://example.com"/>',
    '<rect onclick="x()"/>',
    '<style>@import "x";</style>',
    '<!ENTITY x SYSTEM "file:///etc/passwd">',
  ])
    assert.throws(() => validateSvg(`<svg>${fragment}</svg>`));
});
