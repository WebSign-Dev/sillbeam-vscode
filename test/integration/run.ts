import path from "node:path";
import { existsSync, mkdirSync, writeFileSync, chmodSync, realpathSync } from "node:fs";
import { runTests, downloadAndUnzipVSCode } from "@vscode/test-electron";
async function main() {
  const extensionDevelopmentPath = path.resolve(__dirname, "../../..");
  const fixtures = path.join(extensionDevelopmentPath, ".test-workspace");
  const live = process.argv.includes("--live");
  const liveWorkspace = process.env.SILLBEAM_LIVE_WORKSPACE;
  if (live && !liveWorkspace)
    throw new Error("Set SILLBEAM_LIVE_WORKSPACE to a disposable Core v0.4.x test application.");
  const workspace = live && liveWorkspace ? realpathSync(liveWorkspace) : fixtures;
  if (live && !workspace.startsWith(realpathSync(fixtures) + path.sep))
    throw new Error("Place the disposable Live application inside .test-workspace.");
  if (!existsSync(path.join(workspace, live ? "vendor/autoload.php" : "backend/vendor/autoload.php")))
    throw new Error(live ? "Install Composer dependencies in the Live fixture." : "Run npm run fixture before integration tests.");
  mkdirSync(path.join(workspace, ".vscode"), { recursive: true });
  writeFileSync(
    path.join(workspace, ".vscode/settings.json"),
    JSON.stringify({
      "sillbeam.applicationRoot": live ? "." : "backend",
      ...(live ? { "git.openRepositoryInParentFolders": "never", "workbench.startupEditor": "none" } : {}),
      "sillbeam.debounceMs": 150,
      "sillbeam.automatic": true,
    }),
  );
  let executable = process.env.VSCODE_EXECUTABLE_PATH;
  const installed = process.argv.includes("--installed");
  const architecture = process.argv.includes("--architecture");
  const architectureVisual = process.argv.includes("--architecture-visual");
  const architectureOutput = process.argv.includes("--architecture-output");
  const restricted =
    process.env.SILLBEAM_TEST_UNTRUSTED === "1" ||
    process.argv.includes("--untrusted");
  const testLocale =
    process.argv.find((a) => a.startsWith("--locale="))?.slice(9) ??
    process.env.SILLBEAM_TEST_LOCALE;
  const userData = path.join(
    fixtures,
    live
      ? ".vscode-live-" + (testLocale ?? "en")
      : architectureVisual
        ? ".vscode-visual-" + (testLocale ?? "en")
        : restricted
          ? ".vscode-untrusted"
          : ".vscode-user",
  );
  if (restricted) {
    mkdirSync(path.join(userData, "User"), { recursive: true });
    writeFileSync(
      path.join(userData, "User/settings.json"),
      JSON.stringify({
        "security.workspace.trust.enabled": true,
        "security.workspace.trust.startupPrompt": "never",
        "security.workspace.trust.emptyWindow": false,
      }),
    );
  }
  if (restricted) {
    const real = executable ?? (await downloadAndUnzipVSCode("1.144.0"));
    const wrapper = path.join(workspace, "restricted-vscode.sh");
    const quoted = "'" + real.replaceAll("'", "'\"'\"'") + "'";
    writeFileSync(
      wrapper,
      '#!/usr/bin/env bash\nargs=()\nfor arg; do [[ \"$arg\" == --disable-workspace-trust ]] || args+=(\"$arg\"); done\nexec ' +
        quoted +
        ' \"${args[@]}\"\n',
    );
    chmodSync(wrapper, 0o700);
    executable = wrapper;
  }
  await runTests({
    extensionDevelopmentPath: installed
      ? path.join(extensionDevelopmentPath, "test/install-harness")
      : extensionDevelopmentPath,
    extensionTestsPath: path.resolve(
      __dirname,
      live
        ? "core-live.js"
        : architectureVisual
          ? "architecture-visual.js"
          : architectureOutput
            ? "architecture-output.js"
            : architecture
              ? "architecture.js"
              : installed
                ? "installed.js"
                : restricted
                  ? "trust.js"
                  : "suite.js",
    ),
    ...(executable
      ? { vscodeExecutablePath: executable }
      : { version: "1.144.0" }),
    extensionTestsEnv: { SILLBEAM_TEST_LOCALE: testLocale ?? "en" },
    launchArgs: [
      workspace,
      "--no-sandbox",
      "--disable-gpu",
      "--locale=" + (testLocale ?? "en"),
      ...((process.env.SILLBEAM_VISUAL_QA === "1" || architectureVisual || live) &&
      !restricted
        ? [
            "--remote-debugging-port=9239",
            "--remote-debugging-address=127.0.0.1",
          ]
        : []),
      ...(restricted ? [] : ["--disable-workspace-trust"]),
      "--skip-welcome",
      "--skip-release-notes",
      "--user-data-dir=" + userData,
      "--extensions-dir=" +
        path.join(fixtures, installed ? ".install-extensions" : ".extensions"),
    ],
  });
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
