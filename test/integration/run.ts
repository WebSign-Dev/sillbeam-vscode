import path from "node:path";
import { copyFileSync, existsSync, mkdirSync, writeFileSync, readFileSync, mkdtempSync, rmSync, chmodSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { runTests, downloadAndUnzipVSCode } from "@vscode/test-electron";
import { resolveTestHostExecutable, vsCodeCliInvocation } from "./vscode-launch";

async function main() {
  const extensionDevelopmentPath = path.resolve(__dirname, "../../..");
  const fixtures = path.join(extensionDevelopmentPath, ".test-workspace");
  const live = process.argv.includes("--live");
  const multiRoot = process.argv.includes("--multi-root");
  const liveWorkspace = process.env.SILLBEAM_LIVE_WORKSPACE ?? path.join(fixtures, "core-v0.4-release");
  if (live && !existsSync(liveWorkspace))
    throw new Error("Run npm run fixture:live to prepare the pinned Core v0.4.x fixture.");
  const workspace = live ? realpathSync(liveWorkspace) : fixtures;
  const relative = path.relative(realpathSync(fixtures), workspace);
  if (live && (!relative || relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)))
    throw new Error("Place the disposable Live application inside .test-workspace.");
  if (!existsSync(path.join(workspace, live ? "vendor/autoload.php" : "backend/vendor/autoload.php")))
    throw new Error(live ? "Install Composer dependencies in the Live fixture." : "Run npm run fixture before integration tests.");
  const workspaceConfig = {
    "sillbeam.applicationRoot": live ? "." : "backend",
    ...(live ? { "git.openRepositoryInParentFolders": "never", "workbench.startupEditor": "none" } : {}),
    "sillbeam.debounceMs": 150,
    "sillbeam.automatic": true,
  };
  let workspaceFile = workspace;
  let folderSettings: string | undefined;
  let previousSettings: Buffer | undefined;
  let deepFixtureRoot: string | undefined;
  let depthEight: string | undefined;
  if (multiRoot) {
    workspaceFile = path.join(fixtures, "multi-root.code-workspace");
    writeFileSync(workspaceFile, JSON.stringify({
      folders: [{ path: "backend" }, { path: "app" }],
      settings: {
        "sillbeam.automatic": false,
        "git.openRepositoryInParentFolders": "never",
      },
    }));
    const configDirectory = path.join(fixtures, "backend", ".vscode");
    mkdirSync(configDirectory, { recursive: true });
    folderSettings = path.join(configDirectory, "settings.json");
    if (existsSync(folderSettings)) previousSettings = readFileSync(folderSettings);
    writeFileSync(folderSettings, JSON.stringify({ "sillbeam.applicationRoot": "missing-application" }));
    deepFixtureRoot = mkdtempSync(path.join(fixtures, "backend", "discovery-"));
    depthEight = path.join(deepFixtureRoot, "2", "3", "4", "5", "6", "7", "depth-eight");
    for (const root of [depthEight, path.join(depthEight, "depth-nine")]) {
      mkdirSync(path.join(root, "bin"), { recursive: true });
      writeFileSync(path.join(root, "bin", "console"), "<?php exit(1);");
      writeFileSync(path.join(root, "composer.json"), JSON.stringify({
        config: { "vendor-dir": path.join(fixtures, "backend", "vendor") },
      }));
    }
  } else {
    mkdirSync(path.join(workspace, ".vscode"), { recursive: true });
    writeFileSync(path.join(workspace, ".vscode/settings.json"), JSON.stringify(workspaceConfig));
  }
  let executable = process.env.VSCODE_EXECUTABLE_PATH;
  const installed = process.argv.includes("--installed");
  const profiles = path.join(extensionDevelopmentPath, ".vscode-test");
  mkdirSync(profiles, { recursive: true });
  const profile = mkdtempSync(path.join(profiles, installed ? ".vsix-" : ".host-"));
  const architecture = process.argv.includes("--architecture");
  const architectureVisual = process.argv.includes("--architecture-visual");
  const architectureOutput = process.argv.includes("--architecture-output");
  const restricted =
    process.env.SILLBEAM_TEST_UNTRUSTED === "1" ||
    process.argv.includes("--untrusted");
  const testLocale =
    process.argv.find((a) => a.startsWith("--locale="))?.slice(9) ??
    process.env.SILLBEAM_TEST_LOCALE;
  const userData = path.join(profile, "user");
  const cdpEnabled = !restricted &&
    (process.env.SILLBEAM_VISUAL_QA === "1" || architectureVisual || multiRoot || (live && !installed));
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
    const wrapper = path.join(profile, "restricted-vscode.sh");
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
  const extensions = installed ? path.join(profile, ".install-extensions") : path.join(fixtures, ".extensions");
  const coreStartLog = path.join(profile, "core-starts.jsonl");
  const countedConsole = restricted || (live && !installed)
    ? path.join(workspace, live ? "bin/console" : "backend/bin/console")
    : undefined;
  let originalConsole: string | undefined;
  const cdpHome = path.join(profile, "home");
  const options = {
    extensionDevelopmentPath: installed
      ? path.join(extensionDevelopmentPath, "test/install-harness")
      : extensionDevelopmentPath,
    extensionTestsPath: path.resolve(
      __dirname,
      installed
        ? "installed.js"
        : live
        ? "core-live.js"
          : multiRoot
            ? "multi-root.js"
          : architectureVisual
          ? "architecture-visual.js"
          : architectureOutput
            ? "architecture-output.js"
            : architecture
              ? "architecture.js"
              : restricted
                ? "trust.js"
                : "suite.js",
    ),
    ...(executable
      ? { vscodeExecutablePath: executable }
      : { version: "1.144.0" }),
    extensionTestsEnv: {
      ...(cdpEnabled ? { [process.platform === "win32" ? "USERPROFILE" : "HOME"]: cdpHome } : {}),
      SILLBEAM_TEST_LOCALE: testLocale ?? "en",
      SILLBEAM_INSTALLED_LIVE: live ? "1" : "0",
      SILLBEAM_TEST_USER_DATA: userData,
      SILLBEAM_TEST_CORE_START_LOG: coreStartLog,
      SILLBEAM_TEST_DEPTH_EIGHT: depthEight ?? "",
    },
    launchArgs: [
      workspaceFile,
      "--new-window",
      "--no-sandbox",
      "--disable-gpu",
      "--locale=" + (testLocale ?? "en"),
      ...(restricted ? [] : ["--disable-workspace-trust"]),
      "--skip-welcome",
      "--skip-release-notes",
      "--user-data-dir=" + userData,
      "--extensions-dir=" + extensions,
    ],
  };
  try {
    if (cdpEnabled) {
      // VS Code reads runtime arguments from the home directory before opening user data.
      const runtimeArgs = path.join(cdpHome, ".vscode");
      mkdirSync(runtimeArgs, { recursive: true });
      writeFileSync(path.join(runtimeArgs, "argv.json"), JSON.stringify({ "remote-debugging-port": "0" }));
    }
    if (countedConsole) {
      originalConsole = readFileSync(countedConsole, "utf8");
      writeFileSync(countedConsole, originalConsole.replace(
        /^<\?php\r?\n/,
        "<?php\nfile_put_contents(getenv('SILLBEAM_TEST_CORE_START_LOG'), json_encode(array_slice($argv, 1)).PHP_EOL, FILE_APPEND | LOCK_EX);\n",
      ));
    }
    const languagePacks = process.env.SILLBEAM_TEST_LANGUAGE_PACKS;
    if (languagePacks) {
      mkdirSync(userData, { recursive: true });
      copyFileSync(languagePacks, path.join(userData, "languagepacks.json"));
    }
    if (!installed) {
      await runTests(options);
      return;
    }
    const vsCode = resolveTestHostExecutable(executable ?? await downloadAndUnzipVSCode("1.144.0"));
    const cliRun = (...args: string[]) => {
      const invocation = vsCodeCliInvocation(vsCode, [
        "--user-data-dir", userData, "--extensions-dir", extensions, ...args,
      ]);
      const r = spawnSync(invocation.command, invocation.args, {
        encoding: "utf8",
        shell: invocation.shell,
      });
      if (r.error || r.status !== 0) throw r.error ?? new Error(r.stderr || r.stdout);
      return r.stdout;
    };
    const { version } = JSON.parse(readFileSync(path.join(extensionDevelopmentPath, "package.json"), "utf8"));
    const id = "websign-dev.sillbeam-for-vs-code";
    const candidate = path.join(extensionDevelopmentPath, `sillbeam-for-vs-code-${version}.vsix`);
    const digest = () => createHash("sha256").update(readFileSync(candidate)).digest("hex");
    const sha256 = digest();
    console.log(`Installing ${path.basename(candidate)} (SHA-256 ${sha256})`);
    console.log(cliRun("--install-extension", candidate));
    try {
      await runTests({ ...options, vscodeExecutablePath: vsCode });
    } finally {
      console.log(cliRun("--uninstall-extension", id));
      if (cliRun("--list-extensions").toLowerCase().includes(id))
        throw new Error("Sillbeam remained installed in the isolated profile");
      if (digest() !== sha256) throw new Error("VSIX changed during the installed test");
    }
  } finally {
    if (countedConsole && originalConsole !== undefined)
      writeFileSync(countedConsole, originalConsole);
    if (deepFixtureRoot) rmSync(deepFixtureRoot, { recursive: true, force: true });
    if (folderSettings) {
      if (previousSettings) writeFileSync(folderSettings, previousSettings);
      else rmSync(folderSettings, { force: true });
    }
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
