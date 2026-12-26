import assert from "node:assert/strict";
import { win32 } from "node:path";
import { test } from "node:test";
import { SourceEvidence } from "../../src/analysis/SourceEvidence";

test("deletion forgets only observed paths once, including entire Windows trees", () => {
  const evidence = new SourceEvidence();
  const root = String.raw`D:\Workspace\backend`;
  const parts = (file: string) => win32.relative(root, file).split(win32.sep);
  evidence.add(parts(String.raw`D:\Workspace\backend\src\Billing\Invoice.php`));
  evidence.add(parts(String.raw`D:\Workspace\backend\src\Orders\Order.php`));
  assert.equal(evidence.forget(parts(String.raw`d:\Workspace\backend\src\Notes`)), false);
  assert.equal(evidence.forget(parts(String.raw`d:\Workspace\backend\src\Billing`)), true);
  assert.equal(evidence.forget(parts(String.raw`d:\Workspace\backend\src\Billing\Invoice.php`)), false);
  assert.equal(evidence.forget(parts(String.raw`d:\Workspace\backend\src\Billing`)), false);
  assert.equal(evidence.forget(parts(String.raw`d:\Workspace\backend\src\Orders\Order.php`)), true);
  assert.equal(evidence.forget(["src"]), false, "empty parents are pruned");
});

test("irrelevant and repeated deletions do not affect a large source index", () => {
  const evidence = new SourceEvidence();
  for (let index = 0; index < 100_000; index++) evidence.add(["src", "Billing", `Invoice${index}.php`]);
  for (let index = 0; index < 10_000; index++) {
    assert.equal(evidence.forget(["vendor", String(index), "package.php"]), false);
    assert.equal(evidence.forget(["src", "Notes", String(index)]), false);
  }
  assert.equal(evidence.forget(["src", "Billing"]), true);
  assert.equal(evidence.forget(["src", "Billing"]), false);
});
