import * as vscode from "vscode";
import path from "node:path";
import {
  realpath,
  readFile,
  mkdir,
  mkdtemp,
  lstat,
  rm,
} from "node:fs/promises";
import {
  Application,
  detectCore,
  discoverApplications,
  inside,
} from "./core/CoreDetector";
import { CoreCliClient } from "./core/CoreCliClient";
import { AnalysisCoordinator } from "./analysis/AnalysisCoordinator";
import {
  DoctorReport,
  parseArchitecture,
  parseDoctor,
} from "./analysis/ReportParser";
import { Snapshot } from "./analysis/SnapshotStore";
import { fingerprint } from "./analysis/Fingerprint";
import { settings } from "./configuration/Settings";
import { DiagnosticProvider } from "./diagnostics/DiagnosticProvider";
import { HoverProvider } from "./diagnostics/HoverProvider";
import { resolveLocation } from "./diagnostics/LocationResolver";
import {
  Item,
  action,
  SillbeamViewProvider,
} from "./views/SillbeamViewProvider";
import { OriginalTextProvider } from "./views/OriginalTextProvider";
import { graphExit, graphHtml, validateSvg } from "./views/GraphView";
const t = vscode.l10n.t;
export class SillbeamController implements vscode.Disposable {
  readonly diagnostics = new DiagnosticProvider();
  readonly coordinator: AnalysisCoordinator;
  readonly text = new OriginalTextProvider();
  readonly views = new Map<string, SillbeamViewProvider>();
  readonly status = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    20,
  );
  doctor?: DoctorReport;
  notice = t("Select a Sillbeam application");
  originalState = t("Not loaded");
  graphState = t("Not loaded");
  private readonly disposables: vscode.Disposable[] = [];
  private readonly auxiliary = new Set<AbortController>();
  private detection?: AbortController;
  private original?: { snapshot: Snapshot; text: string };
  private originalTask?: Promise<void>;
  private originalAbort?: AbortController;
  private graph?: { file: string; svg: string; root: string };
  private panel?: vscode.WebviewPanel;
  private explanationsWanted = false;
  private rendered?: Snapshot;
  private liveTimer?: NodeJS.Timeout;
  private rescanTimer?: NodeJS.Timeout;
  private disposed = false;
  private resolving = 0;
  constructor(private readonly context: vscode.ExtensionContext) {
    this.coordinator = new AnalysisCoordinator(
      async (app, signal) => {
        if (!vscode.workspace.isTrusted)
          throw new Error(t("Trust this workspace before running Core."));
        const client = this.client(app);
        await client.verifyPhp(app, signal);
        const before = await fingerprint(app, signal);
        const r = await client.run(
          app,
          ["sillbeam:architecture", "--format=json"],
          signal,
        );
        if (before !== (await fingerprint(app, signal)))
          throw new Error(
            t("Source files changed during the check. Run Check again."),
          );
        try {
          return {
            report: parseArchitecture(r.stdout, r.exitCode),
            durationMs: r.durationMs,
          };
        } catch (e) {
          throw new Error(`${String(e)}\n${r.stderr.slice(0, 2000)}`);
        }
      },
      () => this.changed(),
    );
    this.status.command = "sillbeam.runCheck";
    this.status.show();
    this.registerCommands();
    for (const [id, items] of [
      ["sillbeam.architecture", () => this.architectureItems()],
      ["sillbeam.locations", () => this.locationItems()],
      ["sillbeam.doctor", () => this.doctorItems()],
      ["sillbeam.graph", () => this.graphItems()],
    ] as const) {
      const provider = new SillbeamViewProvider(items);
      this.views.set(id, provider);
      this.disposables.push(
        provider,
        vscode.window.registerTreeDataProvider(id, provider),
      );
    }
    this.disposables.push(
      vscode.workspace.registerTextDocumentContentProvider(
        "sillbeam",
        this.text,
      ),
      vscode.languages.registerHoverProvider(
        { scheme: "file" },
        new HoverProvider(this.diagnostics),
      ),
      vscode.workspace.onDidSaveTextDocument((d) => this.saved(d)),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.contentChanges.length && this.relevant(e.document.uri)) {
          this.invalidate();
          const s = this.config();
          if (!e.document.isDirty && s.automatic)
            this.coordinator.request(s.debounceMs);
          if (s.automatic && s.liveMode) {
            if (this.liveTimer) clearTimeout(this.liveTimer);
            this.liveTimer = setTimeout(() => {
              void this.afterPause(e.document);
            }, s.debounceMs);
          }
        }
      }),
      vscode.workspace.onDidChangeWorkspaceFolders(() => {
        void this.reload();
      }),
      vscode.workspace.onDidGrantWorkspaceTrust(() => {
        void this.reload();
      }),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration("sillbeam")) void this.reload();
      }),
    );
    const watcher = vscode.workspace.createFileSystemWatcher("**/*");
    const disk = (uri: vscode.Uri, changed = false) => {
      if (
        /(?:^|\/)(?:composer\.(?:json|lock)|installed\.json|console)$/.test(
          uri.path,
        )
      ) {
        if (this.rescanTimer) clearTimeout(this.rescanTimer);
        this.rescanTimer = setTimeout(() => {
          void this.reload();
        }, 800);
      }
      if (this.relevant(uri)) {
        if (
          changed &&
          vscode.workspace.textDocuments.some(
            (d) => d.uri.toString() === uri.toString(),
          )
        )
          return;
        this.invalidate();
        if (this.config().automatic)
          this.coordinator.request(this.config().debounceMs);
      }
    };
    this.disposables.push(
      watcher,
      watcher.onDidChange((uri) => disk(uri, true)),
      watcher.onDidCreate(disk),
      watcher.onDidDelete(disk),
    );
  }
  private config() {
    return settings(
      this.coordinator.application
        ? vscode.Uri.file(this.coordinator.application.root)
        : undefined,
    );
  }
  private client(app: Application) {
    const s = settings(vscode.Uri.file(app.root));
    return new CoreCliClient(s.phpExecutable, s.timeoutMs);
  }
  private registerCommands() {
    const commands: Record<string, (...args: unknown[]) => unknown> = {
      runCheck: () => this.runCheck(),
      reload: () => this.reload(),
      selectApplication: () => this.reload(true),
      cancel: () => this.cancel(),
      showDiagnostics: () => this.showDiagnostics(),
      runDoctor: () => this.runDoctor(),
      generateGraph: () => this.generateGraph(),
      focusGraph: () => this.generateGraph(true),
      openGraph: () => this.openGraph(),
      inspectModule: () => this.inspectModule(false),
      inspectModuleVerbose: () => this.inspectModule(true),
      settings: () =>
        vscode.commands.executeCommand(
          "workbench.action.openSettings",
          "@ext:WebSign-Dev.sillbeam-for-vs-code",
        ),
      openLocation: (...args) => this.openLocation(args[0]),
    };
    for (const [name, fn] of Object.entries(commands))
      this.disposables.push(
        vscode.commands.registerCommand(
          `sillbeam.${name}`,
          async (...args: unknown[]) => {
            try {
              return await fn(...args);
            } catch (e) {
              this.notice = String(e);
              this.refresh();
              await vscode.window.showErrorMessage(`Sillbeam: ${String(e)}`);
            }
          },
        ),
      );
  }
  async reload(forcePick = false): Promise<void> {
    const request = ++this.resolving;
    this.detection?.abort();
    const controller = new AbortController();
    this.detection = controller;
    this.cancel();
    this.coordinator.setApplication(undefined);
    this.doctor = undefined;
    this.clearGraph();
    this.notice = t("Looking for Sillbeam applications…");
    this.refresh();
    if (!vscode.workspace.isTrusted) {
      this.notice = t("Trust this workspace before running Core.");
      this.refresh();
      return;
    }
    const folders =
      vscode.workspace.workspaceFolders?.filter(
        (f) => f.uri.scheme === "file",
      ) ?? [];
    const configured = folders
      .map((f) => ({ folder: f, root: settings(f.uri).applicationRoot }))
      .filter((x) => x.root);
    let applications: Application[] = [];
    let issues: string[] = [];
    if (configured.length && !forcePick) {
      for (const item of configured) {
        const candidate = path.resolve(item.folder.uri.fsPath, item.root);
        const folder = await realpath(item.folder.uri.fsPath);
        const canonical = await realpath(candidate).catch(() => candidate);
        if (!inside(folder, canonical)) {
          issues.push(
            t("Configured application root must be inside a workspace folder."),
          );
          continue;
        }
        const d = await detectCore(canonical);
        if (d.application) applications.push(d.application);
        else issues.push(d.reason ?? "");
      }
    } else {
      const result = await discoverApplications(
        folders.map((f) => f.uri.fsPath),
        controller.signal,
      );
      applications = result.applications;
      issues = result.issues;
    }
    if (
      this.disposed ||
      request !== this.resolving ||
      controller.signal.aborted
    )
      return;
    applications = [...new Map(applications.map((a) => [a.root, a])).values()];
    let app: Application | undefined;
    const previous =
      this.context.workspaceState.get<string>("activeApplication");
    if (!forcePick) app = applications.find((a) => a.root === previous);
    if (app) {
    } else if (applications.length === 1 && !forcePick) app = applications[0];
    else if (applications.length) {
      const prior =
        this.context.workspaceState.get<string>("activeApplication");
      const selected = await vscode.window.showQuickPick(
        applications.map((a) => ({
          label: path.basename(a.root),
          description: a.root,
          detail: `Core ${a.version}${a.root === prior ? " · " + t("Previously selected") : ""}`,
          application: a,
        })),
        { title: t("Select a Sillbeam application"), ignoreFocusOut: true },
      );
      app = selected?.application;
    }
    if (
      this.disposed ||
      request !== this.resolving ||
      controller.signal.aborted
    )
      return;
    this.coordinator.setApplication(app);
    this.notice = app
      ? t("Ready")
      : issues.join("\n") ||
        t(
          "No installed Sillbeam Core found. Install Core in your Symfony application and reload.",
        );
    if (app) {
      await this.context.workspaceState.update("activeApplication", app.root);
      if (this.config().automatic) this.coordinator.request();
    }
    this.refresh();
  }
  async runCheck(): Promise<void> {
    if (!this.ensureApplication()) return;
    this.coordinator.request();
  }
  private ensureApplication(): Application | undefined {
    if (!vscode.workspace.isTrusted)
      throw new Error(t("Trust this workspace before running Core."));
    const app = this.coordinator.application;
    if (!app) throw new Error(t("Select a Sillbeam application"));
    return app;
  }
  private relevant(uri: vscode.Uri): boolean {
    const app = this.coordinator.application;
    if (!app || uri.scheme !== "file" || !inside(app.root, uri.fsPath))
      return false;
    if (app.vendor && inside(app.vendor, uri.fsPath)) return false;
    const relative = path.relative(app.root, uri.fsPath);
    if (
      relative
        .split(path.sep)
        .some((p) =>
          [".git", "node_modules", "vendor", "var", "dist", "build"].includes(
            p,
          ),
        )
    )
      return false;
    return (
      /\.(php|ya?ml|xml)$/i.test(uri.fsPath) ||
      /^composer\.(json|lock)$/.test(path.basename(uri.fsPath)) ||
      path.basename(uri.fsPath) === "console"
    );
  }
  private saved(d: vscode.TextDocument): void {
    if (!this.relevant(d.uri)) return;
    this.invalidate();
    const s = this.config();
    if (s.automatic && s.onSave) this.coordinator.request(s.debounceMs);
  }
  private async afterPause(document: vscode.TextDocument): Promise<void> {
    this.liveTimer = undefined;
    if (
      this.disposed ||
      !this.relevant(document.uri) ||
      !this.config().automatic ||
      !this.config().liveMode
    )
      return;
    if (document.isDirty) {
      if (!this.config().saveAfterPause) {
        this.notice = t("Unsaved changes: Core checks saved files only.");
        this.refresh();
        return;
      }
      if (!(await document.save())) return;
    }
    this.coordinator.request(this.config().debounceMs);
  }
  private invalidate(): void {
    this.coordinator.invalidate();
    this.invalidateAuxiliary();
  }
  private invalidateAuxiliary(): void {
    for (const c of this.auxiliary) c.abort();
    this.originalAbort?.abort();
    this.original = undefined;
    this.text.clear();
    this.originalState = t("Not loaded");
    this.clearGraph();
  }
  private changed(): void {
    if (this.disposed) return;
    const snapshot = this.coordinator.snapshots.current;
    if (!snapshot) {
      this.rendered = undefined;
      this.diagnostics.clear();
      this.invalidateAuxiliary();
    } else if (snapshot !== this.rendered) {
      this.rendered = snapshot;
      if (this.explanationsWanted && this.config().autoRefreshDiagnostics)
        void this.showDiagnostics(false).catch((e) => {
          this.originalState = String(e);
          this.refresh();
        });
      void this.diagnostics
        .update(
          snapshot,
          () =>
            this.coordinator.snapshots.current === snapshot && !this.disposed,
        )
        .then(() => this.refresh());
    }
    this.refresh();
  }
  private refresh(): void {
    if (this.disposed) return;
    for (const view of this.views.values()) view.refresh();
    const snapshot = this.coordinator.snapshots.current;
    const label = snapshot ? this.reportStatus(snapshot) : this.phaseLabel();
    this.status.text = `$(shield) Sillbeam: ${label}`;
    this.status.tooltip = this.coordinator.error ?? this.notice;
  }
  private phaseLabel(): string {
    switch (this.coordinator.phase) {
      case "running":
        return t("Checking…");
      case "queued":
        return t("Waiting for changes");
      case "stale":
        return t("Changes pending check");
      case "error":
        return t("Execution error");
      case "cancelled":
        return t("Cancelled");
      default:
        return this.notice;
    }
  }
  private reportStatus(s: Snapshot): string {
    return !s.report.complete
      ? t("Incomplete analysis")
      : s.report.valid
        ? t("Architecture valid")
        : t("Architecture violations");
  }
  architectureItems(): Item[] {
    const app = this.coordinator.application,
      s = this.coordinator.snapshots.current;
    return [
      new Item(
        s ? this.reportStatus(s) : this.phaseLabel(),
        [],
        undefined,
        this.coordinator.error,
      ),
      new Item(
        t("Saved files only"),
        [],
        undefined,
        t(
          "{0} unsaved relevant documents",
          vscode.workspace.textDocuments.filter(
            (d) => d.isDirty && this.relevant(d.uri),
          ).length,
        ),
      ),
      new Item(t("Active application"), [], undefined, app?.root ?? t("None")),
      new Item(t("Core version"), [], undefined, app?.version ?? "—"),
      ...(s
        ? [
            new Item(
              t("Findings / Modules / Projects"),
              [],
              undefined,
              `${s.report.findings.length} / ${s.report.modules.length} / ${s.report.projects.length}`,
            ),
            new Item(t("Duration"), [], undefined, `${s.durationMs} ms`),
            new Item(
              t("Last completed check"),
              [],
              undefined,
              this.coordinator.lastSuccessful
                ? new Date(this.coordinator.lastSuccessful).toLocaleString()
                : "—",
            ),
          ]
        : []),
      action(t("Run Check"), "sillbeam.runCheck"),
      action(t("Full Core explanations"), "sillbeam.showDiagnostics"),
      new Item(t("Explanations"), [], undefined, this.originalState),
      action(t("Select application"), "sillbeam.selectApplication"),
      action(t("Reload"), "sillbeam.reload"),
      action(t("Cancel"), "sillbeam.cancel"),
      action(t("Inspect module"), "sillbeam.inspectModule"),
      action(t("Inspect module (verbose)"), "sillbeam.inspectModuleVerbose"),
      action(t("Settings"), "sillbeam.settings"),
    ];
  }
  locationItems(): Item[] {
    const s = this.coordinator.snapshots.current;
    if (!s) return [new Item(t("No current findings"))];
    const groups = new Map<string, Item[]>();
    for (const [index, f] of s.report.findings.entries()) {
      const file =
        typeof f.context.file === "string"
          ? f.context.file
          : t("No file location");
      const rows = groups.get(file) ?? [];
      const label = `${typeof f.context.line === "number" ? t("Line {0}", f.context.line) + " · " : ""}${f.rule}`;
      rows.push(
        new Item(
          label,
          [],
          {
            command: "sillbeam.openLocation",
            title: t("Open location"),
            arguments: [{ generation: s.generation, index }],
          },
          f.message,
        ),
      );
      groups.set(file, rows);
    }
    return [...groups].map(
      ([file, rows]) =>
        new Item(
          `${path.basename(file)} (${rows.length})`,
          rows,
          undefined,
          file,
        ),
    );
  }
  doctorItems(): Item[] {
    return [
      action(t("Run Doctor"), "sillbeam.runDoctor"),
      ...(this.doctor
        ? [
            new Item(this.doctor.status),
            ...this.doctor.checks.map(
              (c) =>
                new Item(`${c.status} · ${c.id}`, [
                  new Item(c.description),
                  new Item(c.detail),
                ]),
            ),
            ...this.doctor.errors.map(
              (e) => new Item(e.code, [new Item(e.message)]),
            ),
          ]
        : [new Item(t("Not verified"))]),
    ];
  }
  graphItems(): Item[] {
    return [
      new Item(this.graphState),
      action(t("Generate graph"), "sillbeam.generateGraph"),
      action(t("Focus on module"), "sillbeam.focusGraph"),
      action(t("Open graph"), "sillbeam.openGraph"),
    ];
  }
  async openLocation(value: unknown): Promise<void> {
    const args = value as { generation?: number; index?: number } | undefined;
    const s = this.coordinator.snapshots.current;
    if (
      !s ||
      args?.generation !== s.generation ||
      typeof args.index !== "number"
    )
      return;
    const finding = s.report.findings[args.index];
    if (!finding) return;
    const loc = await resolveLocation(s.application.root, finding.context);
    if (!loc) {
      await vscode.window.showInformationMessage(
        t("This finding has no verified file and line."),
      );
      return;
    }
    if (this.coordinator.snapshots.current !== s) return;
    const document = await vscode.workspace.openTextDocument(
      vscode.Uri.file(loc.file),
    );
    if (loc.line >= document.lineCount) return;
    await vscode.window.showTextDocument(document, {
      selection: document.lineAt(loc.line).range,
    });
  }
  async showDiagnostics(show = true): Promise<void> {
    this.explanationsWanted = true;
    const app = this.ensureApplication();
    const snapshot = this.coordinator.snapshots.current;
    if (!app || !snapshot)
      throw new Error(t("Run Check before loading explanations."));
    if (this.original?.snapshot === snapshot) {
      if (show) await this.text.show("Architecture", this.original.text);
      return;
    }
    if (this.originalTask) {
      await this.originalTask;
      if (this.coordinator.snapshots.current !== snapshot) return;
      if (this.original?.snapshot === snapshot) {
        if (show) await this.text.show("Architecture", this.original.text);
        return;
      }
    }
    const controller = new AbortController();
    this.originalAbort = controller;
    this.auxiliary.add(controller);
    this.originalState = t("Loading");
    this.refresh();
    const task = (async () => {
      try {
        const r = await this.client(app).run(
          app,
          ["sillbeam:architecture", "--all", "-v"],
          controller.signal,
        );
        if (![0, 1, 2].includes(r.exitCode))
          throw new Error(r.stderr || `Exit ${r.exitCode}`);
        if (
          this.coordinator.snapshots.current !== snapshot ||
          controller.signal.aborted
        )
          return;
        this.original = { snapshot, text: r.stdout };
        this.originalState = t("Loaded");
        if (show) await this.text.show("Architecture", r.stdout);
        else this.text.update("Architecture", r.stdout);
      } catch (e) {
        if (this.coordinator.snapshots.current === snapshot) {
          this.originalState = controller.signal.aborted
            ? t("Cancelled")
            : String(e);
          if (!controller.signal.aborted) throw e;
        }
      } finally {
        this.auxiliary.delete(controller);
        if (this.originalAbort === controller) this.originalAbort = undefined;
        this.refresh();
      }
    })();
    this.originalTask = task;
    try {
      await task;
    } finally {
      if (this.originalTask === task) this.originalTask = undefined;
    }
  }
  private async auxiliaryRun<T>(
    title: string,
    operation: (app: Application, signal: AbortSignal) => Promise<T>,
  ): Promise<T | undefined> {
    const app = this.ensureApplication();
    if (!app) return;
    const controller = new AbortController();
    this.auxiliary.add(controller);
    try {
      return await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title,
          cancellable: true,
        },
        async (_progress, token) => {
          const listener = token.onCancellationRequested(() =>
            controller.abort(),
          );
          try {
            const result = await operation(app, controller.signal);
            if (
              !controller.signal.aborted &&
              this.coordinator.application === app &&
              !this.disposed
            )
              return result;
          } catch (e) {
            if (!controller.signal.aborted) throw e;
          } finally {
            listener.dispose();
          }
        },
      );
    } finally {
      this.auxiliary.delete(controller);
    }
  }
  async runDoctor(): Promise<void> {
    const result = await this.auxiliaryRun(
      t("Run Doctor"),
      async (app, signal) => {
        const r = await this.client(app).run(
          app,
          ["sillbeam:doctor", "--format=json"],
          signal,
        );
        return parseDoctor(r.stdout, r.exitCode);
      },
    );
    if (result) this.doctor = result;
    this.refresh();
  }
  private async selectModule(): Promise<string | undefined> {
    const snapshot = this.coordinator.snapshots.current;
    if (!snapshot) throw new Error(t("Run Check before selecting a module."));
    const selected = await vscode.window.showQuickPick(
      snapshot.report.modules.map((m) => ({
        label: m.id,
        description: m.class,
        detail: `${m.scope} · ${m.project ?? "shared"}`,
        descriptor: m.class,
      })),
      { title: t("Select module descriptor") },
    );
    if (this.coordinator.snapshots.current !== snapshot) return;
    return selected?.descriptor;
  }
  async inspectModule(verbose: boolean): Promise<void> {
    const descriptor = await this.selectModule();
    if (!descriptor) return;
    const result = await this.auxiliaryRun(
      t("Inspect module"),
      async (app, signal) => {
        const r = await this.client(app).run(
          app,
          ["sillbeam:inspect:module", descriptor, ...(verbose ? ["-v"] : [])],
          signal,
        );
        if (![0, 1, 2].includes(r.exitCode))
          throw new Error(r.stderr || `Exit ${r.exitCode}`);
        return r.stdout;
      },
    );
    if (result !== undefined) await this.text.show("Module", result);
  }
  async generateGraph(focus = false): Promise<void> {
    const descriptor = focus ? await this.selectModule() : undefined;
    if (focus && !descriptor) return;
    this.graphState = t("Loading");
    this.refresh();
    try {
      const result = await this.auxiliaryRun(
        t("Generate graph"),
        async (app, signal) => {
          const cache = this.context.globalStorageUri.fsPath;
          await mkdir(cache, { recursive: true });
          const canonical = await realpath(cache);
          if (inside(app.root, canonical))
            throw new Error("Graph cache must be outside application sources");
          const directory = await mkdtemp(path.join(canonical, "graph-"));
          const file = path.join(directory, "architecture.svg");
          try {
            const r = await this.client(app).run(
              app,
              [
                "sillbeam:graph",
                "--format=svg",
                `--output=${file}`,
                ...(descriptor ? [`--module=${descriptor}`] : []),
              ],
              signal,
            );
            graphExit(r.exitCode);
            const info = await lstat(file);
            if (
              !info.isFile() ||
              info.isSymbolicLink() ||
              info.size > 16 * 1024 * 1024 ||
              !inside(directory, await realpath(file))
            )
              throw new Error("Unsafe graph output");
            const svg = await readFile(file, "utf8");
            validateSvg(svg);
            return { file, svg, root: app.root, exitCode: r.exitCode };
          } catch (e) {
            await rm(directory, { recursive: true, force: true });
            throw e;
          }
        },
      );
      if (result) {
        this.clearGraph();
        this.graph = result;
        this.graphState =
          result.exitCode === 2
            ? t("Incomplete analysis")
            : result.exitCode === 1
              ? t("Architecture violations")
              : t("Loaded");
        this.openGraph();
      } else this.graphState = t("Cancelled");
    } catch (e) {
      this.graphState = String(e);
      throw e;
    } finally {
      this.refresh();
    }
  }
  openGraph(): void {
    if (!this.graph || this.graph.root !== this.coordinator.application?.root)
      throw new Error(t("Generate a graph first."));
    this.panel?.dispose();
    this.panel = vscode.window.createWebviewPanel(
      "sillbeamGraph",
      t("Sillbeam Graph"),
      vscode.ViewColumn.Active,
      { enableScripts: false, localResourceRoots: [] },
    );
    this.panel.webview.html = graphHtml(this.graph.svg);
  }
  private clearGraph(): void {
    const old = this.graph;
    this.graph = undefined;
    this.panel?.dispose();
    this.panel = undefined;
    this.graphState = t("Not loaded");
    if (old) void rm(path.dirname(old.file), { recursive: true, force: true });
  }
  cancel(): void {
    if (this.liveTimer) clearTimeout(this.liveTimer);
    this.liveTimer = undefined;
    for (const c of this.auxiliary) c.abort();
    this.originalAbort?.abort();
    if (
      this.coordinator.phase === "running" ||
      this.coordinator.phase === "queued" ||
      !this.coordinator.snapshots.current
    )
      this.coordinator.cancel();
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.detection?.abort();
    if (this.rescanTimer) clearTimeout(this.rescanTimer);
    this.cancel();
    this.coordinator.dispose();
    this.clearGraph();
    this.diagnostics.dispose();
    this.text.dispose();
    this.status.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
let active: SillbeamController | undefined;
export async function activate(
  context: vscode.ExtensionContext,
): Promise<SillbeamController> {
  active = new SillbeamController(context);
  context.subscriptions.push(active);
  await active.reload();
  return active;
}
export function deactivate(): void {
  active?.dispose();
  active = undefined;
}
