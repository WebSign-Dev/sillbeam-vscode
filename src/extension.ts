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
import { coreTranslation, runArchitectureCheck, usesLiveDiagnostics } from "./core/CoreData";
import { AnalysisCoordinator } from "./analysis/AnalysisCoordinator";
import { DoctorReport, parseDoctor } from "./analysis/ReportParser";
import { Snapshot } from "./analysis/SnapshotStore";
import { fingerprint } from "./analysis/Fingerprint";
import { SourceEvidence } from "./analysis/SourceEvidence";
import { isRelevantFile } from "./analysis/SourceFiles";
import { configurationChange, diagnosisLocale, settings } from "./configuration/Settings";
import { DiagnosticProvider } from "./diagnostics/DiagnosticProvider";
import { HoverProvider } from "./diagnostics/HoverProvider";
import { resolveApplicationFile, resolveLocation } from "./diagnostics/LocationResolver";
import {
  Item,
  action,
  row,
  SillbeamViewProvider,
} from "./views/SillbeamViewProvider";
import {
  ArchitectureViewProvider,
  ArchitectureViewState,
} from "./views/ArchitectureViewProvider";
import { presentCoreDiagnoses, presentUngroupedFindings } from "./views/CoreDiagnosisPresentation";
import { OriginalTextProvider } from "./views/OriginalTextProvider";
import { graphExit, graphHtml, validateSvg } from "./views/GraphView";
const t = vscode.l10n.t;
export class SillbeamController implements vscode.Disposable {
  readonly diagnostics = new DiagnosticProvider();
  readonly coordinator: AnalysisCoordinator;
  readonly text = new OriginalTextProvider();
  readonly views = new Map<string, SillbeamViewProvider>();
  readonly architectureView: ArchitectureViewProvider;
  readonly status = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    20,
  );
  doctor?: DoctorReport;
  private doctorState: "idle" | "loading" | "ready" | "error" | "cancelled" =
    "idle";
  private doctorGeneration = 0;
  private doctorAbort?: AbortController;
  private graphGeneration = 0;
  private graphAbort?: AbortController;
  private readonly graphWork = new Set<Promise<void>>();
  notice = t("Select a Sillbeam application");
  private discoveryWarning?: string;
  private originalPhase: "idle" | "loading" | "ready" | "error" | "cancelled" =
    "idle";
  private originalError?: string;
  private originalEpoch = 0;
  get originalState(): string {
    return t(
      {
        idle: "Not loaded",
        loading: "Loading",
        ready: "Loaded",
        error: "Execution error",
        cancelled: "Cancelled",
      }[this.originalPhase],
    );
  }
  graphState = t("Not loaded");
  private readonly disposables: vscode.Disposable[] = [];
  private readonly auxiliary = new Set<AbortController>();
  private detection?: AbortController;
  private environmentWatch?: { root: string; disposables: vscode.Disposable[] };
  private original?: { snapshot: Snapshot; text: string };
  private originalTask?: Promise<void>;
  private originalAbort?: AbortController;
  private graph?: { file: string; svg: string; root: string };
  private panel?: vscode.WebviewPanel;
  private rendered?: Snapshot;
  private diagnosisFiles: string[] = [];
  private liveTimer?: NodeJS.Timeout;
  private sourceEvidence?: SourceEvidence;
  private rescanTimer?: NodeJS.Timeout;
  private disposed = false;
  private resolving = 0;
  constructor(private readonly context: vscode.ExtensionContext) {
    this.coordinator = new AnalysisCoordinator(
      async (app, signal) => {
        if (!vscode.workspace.isTrusted)
          throw new Error(t("Trust this workspace before running Core."));
        const language = this.config().language;
        const client = this.client(app);
        await client.verifyPhp(app, signal);
        const evidence = new SourceEvidence();
        const before = await fingerprint(app, signal, evidence);
        if (!signal.aborted) this.sourceEvidence = evidence;
        const result = await runArchitectureCheck(
          app.version,
          diagnosisLocale(language, vscode.env.language),
          (args) => client.run(app, args, signal),
        );
        if (before !== (await fingerprint(app, signal)))
          throw new Error(
            t("Source files changed during the check. Run Check again."),
          );
        return { ...result, sourceFingerprint: before };
      },
      (diagnosticsOnly) => this.changed(diagnosticsOnly),
    );
    this.status.command = "sillbeam.runCheck";
    this.status.show();
    this.registerCommands();
    this.architectureView = new ArchitectureViewProvider(
      () => this.architectureState(),
      (generation, file) => this.openDiagnosisFile(generation, file),
    );
    this.disposables.push(
      this.architectureView,
      vscode.window.registerWebviewViewProvider(
        "sillbeam.architecture",
        this.architectureView,
      ),
    );
    for (const [id, items] of [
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
        new HoverProvider(
          this.diagnostics,
          () => this.coordinator.snapshots.current,
        ),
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
      vscode.workspace.onDidDeleteFiles(({ files }) => {
        for (const uri of files) this.sourceChanged(uri, false, true);
      }),
      vscode.workspace.onDidChangeConfiguration((e) => {
        const app = this.coordinator.application;
        const change = configurationChange(e, app && vscode.Uri.file(app.root));
        if (change === "reload") {
          void this.reload();
        } else if (change === "language" && app && usesLiveDiagnostics(app.version)) {
          if (this.config().automatic) this.coordinator.request(0, "diagnostics");
          else this.coordinator.invalidate(true);
        }
      }),
    );
    const watcher = vscode.workspace.createFileSystemWatcher("**/*");
    const disk = (uri: vscode.Uri, changed = false, deleted = false) => {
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
      this.sourceChanged(uri, changed, deleted);
    };
    this.disposables.push(
      watcher,
      watcher.onDidChange((uri) => disk(uri, true)),
      watcher.onDidCreate(disk),
      watcher.onDidDelete((uri) => disk(uri, false, true)),
    );
  }
  private config() {
    const app = this.coordinator.application;
    return this.settingsFor(app && vscode.Uri.file(app.root));
  }
  private settingsFor(root?: vscode.Uri) {
    return settings(vscode.workspace.getConfiguration("sillbeam", root));
  }
  private client(app: Application) {
    const s = this.settingsFor(vscode.Uri.file(app.root));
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
    this.sourceEvidence = undefined;
    this.coordinator.setApplication(undefined);
    this.doctor = undefined;
    this.clearGraph();
    this.discoveryWarning = undefined;
    this.notice = t("Looking for Sillbeam applications…");
    this.refresh();
    if (!vscode.workspace.isTrusted) {
      this.watchEnvironment();
      this.notice = t("Trust this workspace before running Core.");
      this.refresh();
      return;
    }
    const folders =
      vscode.workspace.workspaceFolders?.filter(
        (f) => f.uri.scheme === "file",
      ) ?? [];
    const configured: Application[] = [];
    const issues: string[] = [];
    const searchRoots: string[] = [];
    for (const { uri } of folders) {
      if (controller.signal.aborted) return;
      const root = this.settingsFor(uri).applicationRoot;
      if (!root) {
        searchRoots.push(uri.fsPath);
        continue;
      }
      const folder = await realpath(uri.fsPath).catch(() => undefined);
      const candidate = path.resolve(uri.fsPath, root);
      const canonical = await realpath(candidate).catch(() => candidate);
      if (!folder || !inside(folder, canonical)) {
        issues.push(t("Configured application root must be inside a workspace folder."));
        continue;
      }
      const result = await detectCore(canonical, t);
      if (result.application) configured.push(result.application);
      else if (result.reason) issues.push(`${candidate}: ${result.reason}`);
    }
    const discovered = await discoverApplications(searchRoots, controller.signal, t);
    issues.push(...discovered.issues);
    if (
      this.disposed ||
      request !== this.resolving ||
      controller.signal.aborted
    )
      return;
    const applications = [...new Map(
      [...configured, ...discovered.applications].map((a) => [a.root, a]),
    ).values()];
    const previousRoot = this.context.workspaceState.get<string>("activeApplication");
    const previous = applications.find((application) => application.root === previousRoot);
    let app = previous;
    if (!forcePick && applications.length === 1) app = applications[0];
    else if (applications.length && (forcePick || !previous)) {
      const picker = new vscode.CancellationTokenSource();
      const cancelPicker = () => picker.cancel();
      controller.signal.addEventListener("abort", cancelPicker, { once: true });
      try {
        const selected = await vscode.window.showQuickPick(
          applications.map((application) => ({
            label: path.basename(application.root),
            description: application.root,
            detail: `Core ${application.version}${application === previous ? " · " + t("Previously selected") : ""}`,
            application,
          })),
          { title: t("Select a Sillbeam application"), ignoreFocusOut: true },
          picker.token,
        );
        app = selected?.application ?? previous;
      } finally {
        controller.signal.removeEventListener("abort", cancelPicker);
        picker.dispose();
      }
    }
    if (
      this.disposed ||
      request !== this.resolving ||
      controller.signal.aborted
    )
      return;
    this.coordinator.setApplication(app);
    this.watchEnvironment();
    this.discoveryWarning = discovered.limits.join("\n") || undefined;
    this.notice = app ? t("Ready")
      : applications.length ? t("Select a Sillbeam application")
      : issues.join("\n") || this.discoveryWarning ||
        t("No installed Sillbeam Core found. Install Core in your Symfony application and reload.");
    if (app) {
      await this.context.workspaceState.update("activeApplication", app.root);
      if (controller.signal.aborted) return;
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
    return isRelevantFile(app, uri.fsPath);
  }

  private forgetDeletedSources(uri: vscode.Uri): boolean {
    const app = this.coordinator.application;
    if (!app || uri.scheme !== "file" || !inside(app.root, uri.fsPath)) return false;
    if (!this.sourceEvidence) return isRelevantFile(app, uri.fsPath);
    // Explorer and the disk watcher may report the same deletion. Each file
    // counted in this analysis can invalidate it once, even in a deleted tree.
    const relative = path.relative(app.root, uri.fsPath);
    return this.sourceEvidence.forget(relative ? relative.split(path.sep) : []);
  }

  private sourceChanged(uri: vscode.Uri, changed = false, deleted = false): void {
    if (this.disposed || !(deleted ? this.forgetDeletedSources(uri) : this.relevant(uri))) return;
    if (
      changed &&
      vscode.workspace.textDocuments.some(
        (d) => d.uri.toString() === uri.toString() && !d.isDirty,
      )
    )
      return;
    if (!deleted && this.sourceEvidence && this.coordinator.application) {
      const relative = path.relative(this.coordinator.application.root, uri.fsPath);
      this.sourceEvidence.add(relative.split(path.sep));
    }
    this.invalidate();
    if (this.config().automatic)
      this.coordinator.request(this.config().debounceMs);
  }
  private watchEnvironment(): void {
    const root = this.coordinator.application?.root;
    if (root === this.environmentWatch?.root) return;
    for (const disposable of this.environmentWatch?.disposables ?? [])
      disposable.dispose();
    this.environmentWatch = undefined;
    if (!root) return;
    // Non-recursive explicit watch: the broad recursive watcher may omit existing dotfile changes.
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(root), ".env*"),
    );
    this.environmentWatch = {
      root,
      disposables: [
        watcher,
        watcher.onDidChange((uri) => this.sourceChanged(uri, true)),
        watcher.onDidCreate((uri) => this.sourceChanged(uri)),
        watcher.onDidDelete((uri) => this.sourceChanged(uri, false, true)),
      ],
    };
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
    this.doctorGeneration++;
    this.doctorAbort?.abort();
    this.doctor = undefined;
    this.doctorState = "idle";
    for (const c of this.auxiliary) c.abort();
    this.originalAbort?.abort();
    this.original = undefined;
    this.text.clear();
    this.originalEpoch++;
    this.originalPhase = "idle";
    this.originalError = undefined;
    this.clearGraph();
  }
  private changed(diagnosticsOnly = false): void {
    if (this.disposed) return;
    const snapshot = this.coordinator.snapshots.current;
    if (!snapshot) {
      this.rendered = undefined;
      this.diagnosisFiles = [];
      this.diagnostics.clear();
      if (!diagnosticsOnly) this.invalidateAuxiliary();
    } else if (snapshot !== this.rendered) {
      this.rendered = snapshot;
      this.refresh();
      if (snapshot.report.coreData)
        void this.verifyDiagnosisFiles(snapshot, snapshot.report.coreData);
      else
        void this.showDiagnostics(false).catch(() => undefined);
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
    this.architectureView?.refresh();
    const snapshot = this.coordinator.snapshots.current;
    const label = snapshot ? this.reportStatus(snapshot) : this.phaseLabel();
    this.status.text = `$(shield) Sillbeam: ${label}`;
    const statusDetail = this.coordinator.error ?? this.notice;
    this.status.tooltip = [statusDetail,
      this.discoveryWarning === statusDetail ? undefined : this.discoveryWarning,
    ].filter(Boolean).join("\n");
    for (const [key, value] of Object.entries({
      hasApplication:
        !!this.coordinator.application && vscode.workspace.isTrusted,
      hasSnapshot: !!snapshot,
      hasModules: !!snapshot?.report.modules.length,
      hasGraph: !!this.graph,
      doctorRunning: this.doctorState === "loading",
      busy:
        this.coordinator.phase === "running" ||
        this.coordinator.phase === "queued" ||
        this.auxiliary.size > 0 ||
        (!!this.graphAbort && !this.graphAbort.signal.aborted),
    }))
      void vscode.commands.executeCommand(
        "setContext",
        `sillbeam.${key}`,
        value,
      );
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
    if (!s.report.complete) return t("Incomplete analysis");
    if (s.report.coreData?.export.status === "partial")
      return s.report.valid ? t("Architecture valid · incomplete export") : t("Architecture violations · incomplete export");
    return s.report.valid ? t("Architecture valid") : t("Architecture violations");
  }
  architectureState(): ArchitectureViewState {
    const app = this.coordinator.application,
      snapshot = this.coordinator.snapshots.current,
      phase = this.coordinator.phase;
    const tone: ArchitectureViewState["tone"] = snapshot
      ? snapshot.report.complete && snapshot.report.coreData?.export.status !== "partial"
        ? snapshot.report.valid
          ? "valid"
          : "violations"
        : "incomplete"
      : phase === "running" || phase === "queued"
        ? "running"
        : phase === "error"
          ? "error"
          : "neutral";
    const coreData = snapshot?.report.coreData;
    const status = snapshot
      ? this.reportStatus(snapshot)
      : phase === "idle"
        ? app
          ? t("Ready")
          : t("Select a Sillbeam application")
        : this.phaseLabel();
    return {
      tone,
      status,
      findings: snapshot?.report.findings.length,
      modules: snapshot?.report.modules.length,
      application: app ? path.basename(app.root) : t("None"),
      applicationPath: app?.root,
      coreVersion: app?.version,
      durationMs: snapshot?.durationMs,
      checkedAt: snapshot
        ? new Date(snapshot.finishedAt).toLocaleString()
        : undefined,
      canRun: !!app && vscode.workspace.isTrusted,
      canInspect: !!snapshot?.report.modules.length,
      busy:
        phase === "running" ||
        phase === "queued" ||
        this.auxiliary.size > 0 ||
        (!!this.graphAbort && !this.graphAbort.signal.aborted),
      liveDiagnoses: snapshot && coreData ? {
        generation: snapshot.generation,
        groups: presentCoreDiagnoses(coreData),
        ungroupedFindings: presentUngroupedFindings(coreData),
        openableFiles: this.diagnosisFiles,
        analysis: coreData.analysis,
        export: coreData.export,
        completeness: coreData.completeness,
        pathsUnavailable: coreData.errors.some(({ code }) => code === "export.path_unavailable"),
        exportIssues: coreData.errors.map(({ translations, domain, code }) => {
          const domains = {
            architecture: t("Architecture"),
            diagnostics: t("Core diagnoses"),
            references: t("References"),
            graph: t("Graph"),
            source_inventory: t("Source inventory"),
            doctor: t("Doctor"),
            export: t("Export"),
          };
          const message = coreTranslation(translations, coreData.i18n.included_locales[0]);
          return t("{0}: {1}", domains[domain], message?.message ?? code);
        }),
      } : undefined,
      explanationState: this.originalState,
      explanationPhase: this.originalPhase,
      explanationText:
        snapshot && this.original?.snapshot === snapshot
          ? this.original.text
          : undefined,
      explanationError:
        this.originalPhase === "error" ? this.originalError : undefined,
      canRetryExplanation:
        !!snapshot &&
        (this.originalPhase === "error" || this.originalPhase === "cancelled"),
      detail: this.coordinator.error ?? (!app && this.notice !== this.discoveryWarning ? this.notice : undefined),
      discoveryWarning: this.discoveryWarning,
    };
  }
  locationItems(): Item[] {
    const s = this.coordinator.snapshots.current;
    if (!s) return [row(t("No current findings"), undefined, "info")];
    const groups = new Map<string, Item[]>();
    for (const [index, f] of s.report.findings.entries()) {
      const file =
        typeof f.context.file === "string"
          ? f.context.file
          : t("No file location");
      const hasLine =
        typeof f.context.line === "number" &&
        Number.isSafeInteger(f.context.line) &&
        f.context.line > 0;
      const item = new Item(
        hasLine ? t("Line {0}", f.context.line!) : t("No file location"),
        [],
        hasLine && typeof f.context.file === "string"
          ? {
              command: "sillbeam.openLocation",
              title: t("Open location"),
              arguments: [{ generation: s.generation, index }],
            }
          : undefined,
        f.rule,
      );
      item.tooltip = `${f.message}\n${file}${hasLine ? ":" + f.context.line : ""}\n${f.rule}`;
      item.iconPath = new vscode.ThemeIcon("error");
      const rows = groups.get(file) ?? [];
      rows.push(item);
      groups.set(file, rows);
    }
    return [...groups].map(([file, rows]) => {
      const item = new Item(
        path.basename(file),
        rows,
        undefined,
        String(rows.length),
      );
      item.tooltip = file;
      item.iconPath = new vscode.ThemeIcon("file-code");
      return item;
    });
  }
  doctorItems(): Item[] {
    const icon = (status: string) =>
      status === "verified"
        ? "pass"
        : status === "action required"
          ? "warning"
          : "question";
    const phase =
      this.doctorState === "loading"
        ? t("Loading")
        : this.doctorState === "error"
          ? t("Execution error")
          : this.doctorState === "cancelled"
            ? t("Cancelled")
            : t("Not verified");
    return [
      row(
        this.doctor?.status ?? phase,
        undefined,
        this.doctor
          ? icon(this.doctor.status)
          : this.doctorState === "loading"
            ? "loading~spin"
            : this.doctorState === "error"
              ? "error"
              : "question",
      ),
      action(
        t("Run Doctor"),
        "sillbeam.runDoctor",
        "checklist",
        !!this.coordinator.application && this.doctorState !== "loading",
      ),
      ...(this.doctor?.checks.map((c) =>
        row(
          c.description,
          c.status,
          icon(c.status),
          `${c.id}\n${c.description}\n${c.detail}`,
        ),
      ) ?? []),
      ...(this.doctor?.errors.map((e) => row(e.message, e.code, "error")) ??
        []),
    ];
  }
  graphItems(): Item[] {
    const status = row(
      this.graphState,
      undefined,
      this.graphState === t("Loading") ? "loading~spin" : "type-hierarchy",
    );
    if (this.graph) status.resourceUri = vscode.Uri.file(this.graph.file);
    return [
      status,
      action(
        t("Generate graph"),
        "sillbeam.generateGraph",
        "refresh",
        !!this.coordinator.application,
      ),
      action(
        t("Focus on module"),
        "sillbeam.focusGraph",
        "target",
        !!this.coordinator.snapshots.current?.report.modules.length,
        this.coordinator.snapshots.current
          ? t("Core reported no modules.")
          : t("Run Check before selecting a module."),
      ),
      action(
        t("Open graph"),
        "sillbeam.openGraph",
        "preview",
        !!this.graph,
        t("Generate a graph first."),
      ),
    ];
  }
  private async verifyDiagnosisFiles(
    snapshot: Snapshot,
    data: NonNullable<Snapshot["report"]["coreData"]>,
  ): Promise<void> {
    const candidates = new Set(presentCoreDiagnoses(data).flatMap((group) => group.files));
    const files: string[] = [];
    for (const candidate of candidates) {
      if (this.disposed || this.coordinator.snapshots.current !== snapshot) return;
      if (await resolveApplicationFile(snapshot.application.root, candidate))
        files.push(candidate);
    }
    if (this.disposed || this.coordinator.snapshots.current !== snapshot) return;
    this.diagnosisFiles = files;
    this.architectureView.refresh();
  }
  private async openDiagnosisFile(generation: number, candidate: string): Promise<void> {
    const snapshot = this.coordinator.snapshots.current;
    if (!snapshot || snapshot.generation !== generation || !this.diagnosisFiles.includes(candidate)) return;
    const current = () => !this.disposed && this.coordinator.snapshots.current === snapshot;
    const file = await resolveApplicationFile(snapshot.application.root, candidate);
    if (!current()) return;
    if (!file) {
      this.diagnosisFiles = this.diagnosisFiles.filter((path) => path !== candidate);
      this.architectureView.refresh();
      return;
    }
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
    if (current()) await vscode.window.showTextDocument(document);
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
    if (this.coordinator.snapshots.current !== s) return;
    if (document.isDirty) {
      void vscode.window.showInformationMessage(t("Save the document and run Check again to open this location."));
      return;
    }
    if (loc.line >= document.lineCount) return;
    await vscode.window.showTextDocument(document, {
      selection: document.lineAt(loc.line).range,
    });
  }
  async showDiagnostics(show = true): Promise<void> {
    const app = this.ensureApplication();
    const snapshot = this.coordinator.snapshots.current;
    if (!app || !snapshot)
      throw new Error(t("Run Check before loading explanations."));
    const epoch = this.originalEpoch;
    if (show)
      await vscode.commands.executeCommand("sillbeam.architecture.focus");
    if (
      epoch !== this.originalEpoch ||
      this.coordinator.snapshots.current !== snapshot ||
      this.disposed
    )
      return;
    if (snapshot.report.coreData) return;
    if (this.originalTask) {
      try {
        await this.originalTask;
      } catch {
        /* Each prior request owns its own error state. */
      }
      if (
        epoch === this.originalEpoch &&
        this.coordinator.snapshots.current === snapshot &&
        !this.disposed
      )
        return this.showDiagnostics(false);
      return;
    }
    const controller = new AbortController();
    this.originalAbort = controller;
    this.auxiliary.add(controller);
    const current = () =>
      !controller.signal.aborted &&
      !this.disposed &&
      this.originalAbort === controller &&
      this.coordinator.snapshots.current === snapshot;
    const verify = async () => {
      if (!current()) return false;
      const evidence = await fingerprint(app, controller.signal);
      if (!current()) return false;
      if (evidence !== snapshot.sourceFingerprint) {
        this.notice = t(
          "Saved sources differ from this snapshot. Run Check again.",
        );
        this.invalidate();
        return false;
      }
      return true;
    };
    this.originalPhase = "loading";
    this.originalError = undefined;
    this.refresh();
    const task = (async () => {
      try {
        if (!(await verify())) return;
        if (this.original?.snapshot === snapshot) {
          this.originalPhase = "ready";
          return;
        }
        const r = await this.client(app).run(
          app,
          ["sillbeam:architecture", "--all", "-v"],
          controller.signal,
        );
        if (!current()) return;
        const expected =
          snapshot.report.status === "valid"
            ? 0
            : snapshot.report.status === "violations"
              ? 1
              : 2;
        if (r.exitCode !== expected || !r.stdout.trim())
          throw new Error(
            t(
              "Core explanation could not be loaded (exit {0}, expected {1}). Retry the explanation.",
              r.exitCode,
              expected,
            ),
          );
        if (!(await verify())) return;
        this.original = { snapshot, text: r.stdout };
        this.originalPhase = "ready";
      } catch (e) {
        if (current()) {
          this.original = undefined;
          this.originalPhase = "error";
          this.originalError = e instanceof Error ? e.message : String(e);
          throw e;
        }
        if (
          this.originalAbort === controller &&
          this.coordinator.snapshots.current === snapshot &&
          controller.signal.aborted
        )
          this.originalPhase = "cancelled";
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
    controller = new AbortController(),
  ): Promise<T | undefined> {
    const app = this.ensureApplication();
    if (!app) return;
    this.auxiliary.add(controller);
    this.refresh();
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
      this.refresh();
    }
  }
  async runDoctor(): Promise<void> {
    this.ensureApplication();
    const request = ++this.doctorGeneration;
    this.doctorAbort?.abort();
    const controller = new AbortController();
    this.doctorAbort = controller;
    this.doctor = undefined;
    this.doctorState = "loading";
    this.refresh();
    try {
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
        controller,
      );
      if (request !== this.doctorGeneration || this.disposed) return;
      this.doctor = result;
      this.doctorState = result ? "ready" : "cancelled";
    } catch (e) {
      if (request === this.doctorGeneration && !this.disposed) {
        this.doctorState = "error";
        throw e;
      }
    } finally {
      if (this.doctorAbort === controller) this.doctorAbort = undefined;
      this.refresh();
    }
  }
  private async selectModule(
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    const snapshot = this.coordinator.snapshots.current;
    if (!snapshot) throw new Error(t("Run Check before selecting a module."));
    if (!snapshot.report.modules.length)
      throw new Error(t("Core reported no modules."));
    if (signal?.aborted) return;
    const cancellation = new vscode.CancellationTokenSource();
    const cancel = () => cancellation.cancel();
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      const selected = await vscode.window.showQuickPick(
        snapshot.report.modules.map((m) => ({
          label: m.id,
          description: m.class,
          detail: `${m.scope} · ${m.project ?? "shared"}`,
          descriptor: m.class,
        })),
        { title: t("Select module descriptor") },
        cancellation.token,
      );
      if (this.coordinator.snapshots.current !== snapshot) return;
      return selected?.descriptor;
    } finally {
      signal?.removeEventListener("abort", cancel);
      cancellation.dispose();
    }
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
          throw new Error(t("Core module inspection failed (exit {0}).", r.exitCode));
        return r.stdout;
      },
    );
    if (result !== undefined) await this.text.show("Module", result);
  }
  async generateGraph(focus = false): Promise<void> {
    const task = this.exportGraph(focus);
    this.graphWork.add(task);
    try {
      await task;
    } finally {
      this.graphWork.delete(task);
    }
  }
  private async exportGraph(focus: boolean): Promise<void> {
    const app = this.ensureApplication();
    if (!app) return;
    const request = ++this.graphGeneration;
    this.graphAbort?.abort();
    const controller = new AbortController();
    this.graphAbort = controller;
    let ownedDirectory: string | undefined;
    const current = () =>
      request === this.graphGeneration &&
      !controller.signal.aborted &&
      !this.disposed &&
      this.coordinator.application === app;
    try {
      this.graphState = t("Loading");
      this.refresh();
      const descriptor = focus
        ? await this.selectModule(controller.signal)
        : undefined;
      if (!current() || (focus && !descriptor)) {
        if (request === this.graphGeneration && !this.disposed)
          this.graphState = t("Cancelled");
        return;
      }
      this.graphState = t("Loading");
      this.refresh();
      const result = await this.auxiliaryRun(
        t("Generate graph"),
        async (application, signal) => {
          const cache = this.context.globalStorageUri.fsPath;
          await mkdir(cache, { recursive: true });
          const canonical = await realpath(cache);
          if (inside(application.root, canonical))
            throw new Error("Graph cache must be outside application sources");
          ownedDirectory = await mkdtemp(path.join(canonical, "graph-"));
          const file = path.join(ownedDirectory, "architecture.svg");
          if (signal.aborted) throw new Error("Process cancelled");
          const r = await this.client(application).run(
            application,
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
            !inside(ownedDirectory, await realpath(file))
          )
            throw new Error("Unsafe graph output");
          const svg = await readFile(file, "utf8");
          validateSvg(svg);
          return { file, svg, root: application.root, exitCode: r.exitCode };
        },
        controller,
      );
      if (result && current()) {
        const old = this.graph;
        this.graph = result;
        ownedDirectory = undefined;
        this.graphState =
          result.exitCode === 2
            ? t("Incomplete analysis")
            : result.exitCode === 1
              ? t("Architecture violations")
              : t("Loaded");
        this.openGraph();
        if (old) await this.removeGraphDirectory(path.dirname(old.file));
      } else if (request === this.graphGeneration && !this.disposed)
        this.graphState = t("Cancelled");
    } catch (e) {
      if (current()) {
        this.graphState = t("Execution error");
        throw e;
      }
    } finally {
      if (ownedDirectory) await this.removeGraphDirectory(ownedDirectory);
      if (this.graphAbort === controller) this.graphAbort = undefined;
      this.refresh();
    }
  }
  private async removeGraphDirectory(directory: string): Promise<void> {
    const work = rm(directory, { recursive: true, force: true });
    this.graphWork.add(work);
    try {
      await work;
    } finally {
      this.graphWork.delete(work);
    }
  }
  async settled(): Promise<void> {
    while (this.graphWork.size) await Promise.allSettled([...this.graphWork]);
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
    this.graphGeneration++;
    this.graphAbort?.abort();
    const old = this.graph;
    this.graph = undefined;
    this.panel?.dispose();
    this.panel = undefined;
    this.graphState = t("Not loaded");
    if (old) void this.removeGraphDirectory(path.dirname(old.file));
  }
  cancel(): void {
    this.originalEpoch++;
    if (this.liveTimer) clearTimeout(this.liveTimer);
    this.liveTimer = undefined;
    for (const c of this.auxiliary) c.abort();
    this.originalAbort?.abort();
    this.graphAbort?.abort();
    this.doctorAbort?.abort();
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
    for (const disposable of this.environmentWatch?.disposables ?? [])
      disposable.dispose();
    this.environmentWatch = undefined;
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
export async function deactivate(): Promise<void> {
  const controller = active;
  active = undefined;
  controller?.dispose();
  await controller?.settled();
}
