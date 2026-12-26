import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import type { CoreLiveDocument } from "../core/CoreData";
import type { DiagnosisPresentation } from "./CoreDiagnosisPresentation";

/** Presentation only; every value is read from the existing controller. */
export interface ArchitectureViewState {
  tone: "valid" | "violations" | "incomplete" | "running" | "neutral" | "error";
  status: string;
  findings?: number;
  modules?: number;
  application: string;
  applicationPath?: string;
  coreVersion?: string;
  durationMs?: number;
  checkedAt?: string;
  canRun: boolean;
  canInspect: boolean;
  busy: boolean;
  liveDiagnoses?: Pick<CoreLiveDocument, "analysis" | "export" | "completeness"> & {
    generation: number;
    groups: DiagnosisPresentation[];
    ungroupedFindings: DiagnosisPresentation["findings"];
    openableFiles: string[];
    pathsUnavailable: boolean;
    exportIssues: string[];
  };
  explanationState: string;
  explanationPhase: "idle" | "loading" | "ready" | "error" | "cancelled";
  explanationText?: string;
  explanationError?: string;
  canRetryExplanation: boolean;
  detail?: string;
  discoveryWarning?: string;
}

const commands = new Set([
  "sillbeam.showDiagnostics",
  "sillbeam.runCheck",
  "sillbeam.cancel",
  "sillbeam.selectApplication",
  "sillbeam.inspectModule",
  "sillbeam.inspectModuleVerbose",
  "sillbeam.settings",
  "sillbeam.reload",
]);

export class ArchitectureViewProvider
  implements vscode.WebviewViewProvider, vscode.Disposable
{
  private view?: vscode.WebviewView;
  private listeners: vscode.Disposable[] = [];
  private readonly updated = new vscode.EventEmitter<void>();
  readonly onDidChange = this.updated.event;
  constructor(
    private readonly readState: () => ArchitectureViewState,
    private readonly openDiagnosisFile: (generation: number, file: string) => Promise<void>,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.release();
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.webview.html = architectureHtml();
    this.listeners = [
      view.webview.onDidReceiveMessage((message: unknown) => {
        if (!message || typeof message !== "object") return;
        const { type, command, generation, index, file } = message as {
          type?: unknown;
          command?: unknown;
          generation?: unknown;
          index?: unknown;
          file?: unknown;
        };
        if (type === "ready") {
          this.refresh();
          return;
        }
        if (type === "openDiagnosisFile") {
          if (typeof generation === "number" && Number.isSafeInteger(generation) &&
              typeof file === "string")
            void this.openDiagnosisFile(generation, file).catch(() => undefined);
          return;
        }
        if (type === "openLocation") {
          if (typeof generation !== "number" || typeof index !== "number" ||
              !Number.isSafeInteger(index) || index < 0) return;
          void vscode.commands
            .executeCommand("sillbeam.openLocation", { generation, index })
            .then(undefined, () => undefined);
          return;
        }
        if (
          type !== "command" ||
          typeof command !== "string" ||
          !commands.has(command)
        )
          return;
        const state = this.readState();
        if (command === "sillbeam.runCheck" && !state.canRun) return;
        if (command === "sillbeam.cancel" && !state.busy) return;
        if (
          command === "sillbeam.showDiagnostics" &&
          !state.canRetryExplanation
        )
          return;
        if (command.startsWith("sillbeam.inspectModule") && !state.canInspect)
          return;
        void vscode.commands
          .executeCommand(command)
          .then(undefined, () => undefined);
      }),
      view.onDidChangeVisibility(() => {
        if (view.visible) this.refresh();
      }),
      view.onDidDispose(() => {
        if (this.view === view) this.release();
      }),
    ];
  }
  refresh(): void {
    this.updated.fire();
    if (this.view)
      void this.view.webview.postMessage({
        type: "state",
        state: this.readState(),
      });
  }
  private release(): void {
    for (const listener of this.listeners) listener.dispose();
    this.listeners = [];
    this.view = undefined;
  }
  dispose(): void {
    this.release();
    this.updated.dispose();
  }
}

/** Static, nonce-protected shell. Runtime/Core strings only enter via textContent. */
export function architectureHtml(): string {
  const nonce = randomBytes(24).toString("base64");
  const escape = (text: string) =>
    text.replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c]!,
    );
  const label = (text: string) => escape(vscode.l10n.t(text));
  const categories = escape(JSON.stringify({
    finding: vscode.l10n.t("Finding"),
    declared_cycle: vscode.l10n.t("Declared cycle"),
    declared_dependency: vscode.l10n.t("Declared dependency"),
    observed_reference: vscode.l10n.t("Observed reference"),
    disabled_module: vscode.l10n.t("Disabled module"),
    duplicate_module_key: vscode.l10n.t("Duplicate module key"),
    duplicate_project_id: vscode.l10n.t("Duplicate project ID"),
    host_assignment: vscode.l10n.t("Host assignment"),
  }));
  return `<!doctype html><html lang="${escape(vscode.env.language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'">
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;padding:16px 14px 20px;background:var(--vscode-sideBar-background);color:var(--vscode-foreground);font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);line-height:1.5;overflow-wrap:anywhere}
[hidden]{display:none!important}.assessment{display:flex;align-items:flex-start;gap:10px}.status-symbol{flex:none;width:24px;height:24px;border:1.5px solid currentColor;border-radius:50%;display:grid;place-items:center;font-size:15px;font-weight:600;margin-top:1px;color:var(--vscode-descriptionForeground)}
h1{margin:0;font-size:18px;font-weight:600;line-height:1.35;letter-spacing:-.2px}.assessment[data-tone=valid] .status-symbol{color:var(--vscode-testing-iconPassed,var(--vscode-foreground))}.assessment[data-tone=violations] .status-symbol{color:var(--vscode-editorWarning-foreground)}.assessment[data-tone=incomplete] .status-symbol,.assessment[data-tone=error] .status-symbol{color:var(--vscode-errorForeground)}.assessment[data-tone=running] .status-symbol{color:var(--vscode-progressBar-background);border-right-color:transparent;animation:spin 1s linear infinite}
.metrics{display:flex;flex-wrap:wrap;align-items:baseline;gap:5px;margin:14px 0 10px}.metric strong{font-size:19px;font-weight:600;font-variant-numeric:tabular-nums}.metric span{color:var(--vscode-descriptionForeground);font-size:12px}.separator{color:var(--vscode-descriptionForeground);margin:0 3px}.context{color:var(--vscode-descriptionForeground);font-size:12px;margin-bottom:16px}.application{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.metadata{margin-top:2px;font-variant-numeric:tabular-nums}
.controls{display:flex;flex-wrap:wrap;gap:8px}button{font:inherit;border:1px solid transparent;border-radius:2px;line-height:1.4;padding:6px 10px;cursor:pointer;min-width:0}button:focus-visible,summary:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:2px}button:disabled{cursor:default;opacity:.5}.primary{flex:1 1 130px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);font-weight:600}.primary:hover:enabled{background:var(--vscode-button-hoverBackground)}.cancel{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}.cancel:hover{background:var(--vscode-button-secondaryHoverBackground)}
.secondary{margin-top:10px;color:var(--vscode-descriptionForeground);font-size:12px}summary{cursor:pointer;width:fit-content;padding:3px 0}summary:hover{color:var(--vscode-foreground)}.secondary-actions{display:flex;flex-direction:column;align-items:stretch;gap:2px;padding-top:5px}.secondary-actions button{text-align:left;background:transparent;color:var(--vscode-foreground);padding:5px 8px}.secondary-actions button:hover:enabled{background:var(--vscode-toolbar-hoverBackground)}.detail{margin-top:8px;font-size:12px}.detail p{color:var(--vscode-descriptionForeground);white-space:pre-wrap;margin:6px 0}
body{overflow-y:auto;scrollbar-color:var(--vscode-scrollbarSlider-background) transparent}.core-output{white-space:pre-wrap;overflow-wrap:anywhere;word-break:normal;font:inherit;line-height:1.65;tab-size:2;min-width:0}.core-output:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:3px}.result-error{white-space:pre-wrap;color:var(--vscode-errorForeground);font-size:12px;margin:0 0 10px}.retry{margin:0 0 10px}
.results{border-top:1px solid var(--vscode-panel-border,var(--vscode-widget-border));margin-top:18px;padding-top:14px}h2{font-size:13px;font-weight:600;margin:0 0 9px}.result-state{color:var(--vscode-descriptionForeground);font-size:12px;margin:0;padding:2px 0 12px}.saved{font-size:11px;color:var(--vscode-descriptionForeground);margin:8px 0 0}
.diagnosis{border-top:1px solid var(--vscode-panel-border,var(--vscode-widget-border));padding:11px 0}
.diagnosis:first-of-type{padding-top:7px;border-top:0}
.diagnosis h3{margin:0;font-size:14px;font-weight:600;line-height:1.4}
.diagnosis h4{font-size:12px;margin:9px 0 3px;font-weight:600}
.diagnosis p{margin:3px 0 6px}
.diagnosis-meta,.diagnosis-count,.diagnosis-modules{font-size:12px;color:var(--vscode-descriptionForeground)}
.diagnosis-count{display:block;margin-top:7px}
.diagnosis ol,.diagnosis-findings{padding-inline-start:18px;margin:3px 0 7px}
.diagnosis li+li{margin-top:4px}
.diagnosis-steps{white-space:pre-wrap}
.diagnosis-paths{list-style:none;padding:0;margin:2px 0 5px;font-size:12px}
.diagnosis-paths li+li{margin-top:1px}
.diagnosis-paths code{padding:0;background:transparent;font-family:var(--vscode-editor-font-family);font-size:inherit}
.diagnosis-details{margin-top:4px;font-size:12px}
.diagnosis-details summary{color:var(--vscode-descriptionForeground);max-width:100%}
.diagnosis-details summary:hover{color:var(--vscode-foreground)}
.diagnosis-caution{border-inline-start:2px solid var(--vscode-editorWarning-foreground);padding-inline-start:7px}
.location-link{background:transparent;color:var(--vscode-textLink-foreground);font-size:12px;text-align:start;padding:0;max-width:100%;overflow-wrap:anywhere;text-decoration:underline}
.location-link:hover{color:var(--vscode-textLink-activeForeground)}
@media(max-height:240px){body{padding-top:10px;padding-bottom:12px}h1{font-size:16px}.status-symbol{width:21px;height:21px}.metrics{margin:8px 0 6px}.context{margin-bottom:8px}.secondary{margin-top:7px}}
@keyframes spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.assessment[data-tone=running] .status-symbol{animation:none}}@media(max-width:230px){body{padding:12px 10px}.assessment{gap:8px}.status-symbol{width:21px;height:21px}h1{font-size:15px}.metrics{gap:4px}.metric strong{font-size:17px}}
</style></head><body>
<main aria-label="${label("Architecture")}">
<div id="assessment" class="assessment" data-tone="neutral" role="status" aria-live="polite"><span id="status-symbol" class="status-symbol" aria-hidden="true">·</span><h1 id="status">${label("Loading")}</h1></div>
<div class="metrics" aria-label="${label("Findings / Modules")}"><div class="metric"><strong id="findings">—</strong> <span id="findings-label" data-singular="${label("Finding")}" data-plural="${label("Findings")}">${label("Findings")}</span></div><span class="separator" aria-hidden="true">·</span><div class="metric"><strong id="modules">—</strong> <span id="modules-label" data-singular="${label("Module")}" data-plural="${label("Modules")}">${label("Modules")}</span></div></div>
<div class="context"><div id="application" class="application"></div><div id="metadata" class="metadata"></div></div>
<p id="discovery-warning" class="result-state" role="status" hidden></p>
<div class="controls"><button id="run" class="primary" data-command="sillbeam.runCheck" disabled>${label("Run Check")}</button><button id="cancel" class="cancel" data-command="sillbeam.cancel" hidden>${label("Cancel")}</button></div>
<details class="secondary"><summary>${label("More actions")}</summary><div class="secondary-actions"><button data-command="sillbeam.selectApplication">${label("Select application")}</button><button id="inspect" data-command="sillbeam.inspectModule" disabled>${label("Inspect module")}</button><button id="inspect-verbose" data-command="sillbeam.inspectModuleVerbose" disabled>${label("Inspect module (verbose)")}</button><button data-command="sillbeam.settings">${label("Settings")}</button><button data-command="sillbeam.reload">${label("Reload")}</button></div></details>
<details id="detail" class="detail" hidden><summary>${label("Details")}</summary><p id="detail-text"></p></details>
<section class="results" aria-labelledby="core-results-title"><h2 id="core-results-title" data-legacy="${label("Core explanations")}" data-live="${label("Core diagnoses")}">${label("Core explanations")}</h2><div id="core-results"><p id="result-state" class="result-state" role="status">${label("Not loaded")}</p><p id="explanation-error" class="result-error" role="alert" hidden></p><button id="retry" class="cancel retry" data-command="sillbeam.showDiagnostics" hidden>${label("Retry Core explanations")}</button><div id="explanation-text" class="core-output" tabindex="0" aria-label="${label("Core explanations")}" hidden></div></div><div id="live-diagnoses" hidden
data-partial="${label("Partial Core export. Counts reflect available evidence.")}"
data-paths-unavailable="${label("Some source paths could not be verified. Run Check again after changing those sources.")}"
data-export-unavailable="${label("Core export unavailable.")}"
data-empty="${label("No Core diagnoses")}" data-incomplete="${label("Core diagnostics are incomplete")}"
data-modules="${label("Affected modules")}" data-problem="${label("Problem")}" data-impact="${label("Impact")}"
data-caution="${label("Caution")}" data-technical="${label("Procedure")}" data-option="${label("Possible resolution")}"
data-categories="${categories}" data-error="${label("Error")}" data-fatal="${label("Fatal")}"
data-files="${label("Affected files")}" data-configuration="${label("Configuration")}"
data-background="${label("Problem and background")}" data-technical-details="${label("Technical details")}"
data-rules="${label("Rule codes")}" data-diagnosis-id="${label("Diagnosis ID")}"
data-no-resolution="${label("Core did not provide a concrete resolution.")}"
data-finding="${label("Finding")}" data-findings="${label("Findings")}"
data-ungrouped="${label("Findings without a Core diagnosis")}"></div></section>
<p class="saved">${label("Saved files only")}</p>
</main><script nonce="${nonce}">
const vscode=acquireVsCodeApi();const el=id=>document.getElementById(id);
for(const button of document.querySelectorAll('button[data-command]'))button.addEventListener('click',()=>{if(!button.disabled)vscode.postMessage({type:'command',command:button.dataset.command});});
const number=new Intl.NumberFormat(document.documentElement.lang);
function append(parent,tag,text,style){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(style)node.className=style;
  parent.append(node);
  return node;
}
let diagnosisGeneration;
let fileRows=[];
function updateDiagnosisFiles(files){
  const openable=new Set(files);
  for(const {file,text,button} of fileRows){
    button.hidden=!openable.has(file);
    text.hidden=!button.hidden;
  }
}
function renderDiagnoses(live){
  const region=el('live-diagnoses');
  const title=el('core-results-title');
  title.textContent=live?title.dataset.live:title.dataset.legacy;
  el('core-results').hidden=!!live;
  region.hidden=!live;
  if(diagnosisGeneration===live?.generation){
    if(live)updateDiagnosisFiles(live.openableFiles);
    return;
  }
  diagnosisGeneration=live?.generation;
  region.replaceChildren();
  fileRows=[];
  if(!live)return;
  const labels=region.dataset;
  if(live.export.status==='partial')append(region,'p',labels.partial,'result-state');
  if(live.export.status==='unavailable')append(region,'p',labels.exportUnavailable,'result-state');
  else if(live.completeness.diagnostics!=='complete')append(region,'p',labels.incomplete,'result-state');
  else if(!live.groups.length)append(region,'p',labels.empty,'result-state');
  if(live.pathsUnavailable)append(region,'p',labels.pathsUnavailable,'result-state');
  for(const issue of new Set(live.exportIssues))append(region,'p',issue,'result-state');
  const categories=JSON.parse(labels.categories);
  function paragraph(parent,label,text,style){
    if(!text)return;
    append(parent,'h4',label);
    append(parent,'p',text,style);
  }
  function pathText(parent,value){
    const code=append(parent,'code');
    const segments=value.split('/');
    for(const [index,segment] of segments.entries()){
      if(index)append(code,'wbr');
      code.append(segment+(index<segments.length-1?'/':''));
    }
    return code;
  }
  function values(parent,label,entries,linkFiles){
    if(!entries.length)return;
    append(parent,'h4',label);
    const list=append(parent,'ul',undefined,'diagnosis-paths');
    for(const value of new Set(entries)){
      const row=append(list,'li');
      if(!linkFiles){
        append(row,'code',value);
        continue;
      }
      const text=pathText(row,value);
      const button=append(row,'button',undefined,'location-link');
      button.type='button';
      pathText(button,value);
      button.addEventListener('click',()=>vscode.postMessage({
        type:'openDiagnosisFile',generation:live.generation,file:value
      }));
      fileRows.push({file:value,text,button});
    }
  }
  function renderFindings(parent,heading,findings,resolution){
    append(parent,'h4',heading);
    const list=append(parent,'ul',undefined,'diagnosis-findings');
    for(const finding of findings){
      const item=append(list,'li',finding.message);
      if(finding.detail?.problem)append(item,'p',finding.detail.problem);
      if(finding.detail?.impact)append(item,'p',finding.detail.impact,finding.detail.caution?'diagnosis-caution':undefined);
      if(finding.hint && ![finding.detail?.problem,finding.detail?.impact,...(resolution?.steps??[])].includes(finding.hint))
        append(item,'p',finding.hint);
      if(finding.location){
        const row=append(item,'div');
        const link=append(row,'button',finding.location.path+':'+number.format(finding.location.line),'location-link');
        link.type='button';
        link.addEventListener('click',()=>vscode.postMessage({type:'openLocation',generation:live.generation,index:finding.index}));
      }
    }
  }
  for(const group of live.groups){
    const article=append(region,'article',undefined,'diagnosis');
    append(article,'h3',group.title);
    append(article,'p',(group.category||categories[group.basis])+' · '+labels[group.severity],'diagnosis-meta');
    paragraph(article,labels.modules,group.modules.join(', '),'diagnosis-modules');
    const resolution=group.resolution;
    if(resolution){
      append(article,'h4',labels[resolution.kind]);
      const list=append(article,'ol',undefined,'diagnosis-steps');
      for(const step of resolution.steps)append(list,'li',step);
      paragraph(article,labels.caution,group.caution,'diagnosis-caution');
    }else{
      append(article,'p',labels.noResolution,'diagnosis-meta');
    }
    values(article,labels.files,group.files,true);
    values(article,labels.configuration,resolution?.configuration??[],false);
    const count=group.findings.length;
    append(article,'span',number.format(count)+' '+(count===1?labels.finding:labels.findings),'diagnosis-count');

    const details=append(article,'details',undefined,'diagnosis-details');
    append(details,'summary',labels.background);
    paragraph(details,labels.problem,group.problem);
    paragraph(details,labels.impact,group.impact);
    if(!resolution)paragraph(details,labels.caution,group.caution,'diagnosis-caution');
    if(count)renderFindings(details,labels.findings,group.findings,resolution);
    append(details,'h4',labels.technicalDetails);
    const metadata=append(details,'ul',undefined,'diagnosis-paths');
    append(metadata,'li',labels.diagnosisId+' · '+group.id);
    if(group.ruleCodes.length)append(metadata,'li',labels.rules+' · '+group.ruleCodes.join(', '));
  }
  if(live.ungroupedFindings.length){
    const ungrouped=append(region,'section');
    ungrouped.id='ungrouped-findings';
    renderFindings(ungrouped,labels.ungrouped,live.ungroupedFindings);
  }
  updateDiagnosisFiles(live.openableFiles);
}
window.addEventListener('message',event=>{if(event.data?.type!=='state')return;const s=event.data.state;
renderDiagnoses(s.liveDiagnoses);
el('assessment').dataset.tone=s.tone;el('status').textContent=s.status;el('status-symbol').textContent=({valid:'✓',violations:'!',incomplete:'!',error:'!',running:'',neutral:'·'})[s.tone]??'·';
el('findings').textContent=s.findings===undefined?'—':new Intl.NumberFormat().format(s.findings);el('modules').textContent=s.modules===undefined?'—':new Intl.NumberFormat().format(s.modules);
el('findings-label').textContent=s.findings===1?el('findings-label').dataset.singular:el('findings-label').dataset.plural;el('modules-label').textContent=s.modules===1?el('modules-label').dataset.singular:el('modules-label').dataset.plural;
el('application').textContent=s.application;el('application').title=s.applicationPath??s.application;el('metadata').textContent=[s.coreVersion?'Core '+s.coreVersion:'',s.durationMs===undefined?'':s.durationMs+' ms'].filter(Boolean).join(' · ');el('metadata').title=s.checkedAt??'';
el('discovery-warning').hidden=!s.discoveryWarning;el('discovery-warning').textContent=s.discoveryWarning??'';
el('run').disabled=!s.canRun;el('cancel').hidden=!s.busy;el('inspect').disabled=!s.canInspect;el('inspect-verbose').disabled=!s.canInspect;el('result-state').textContent=s.explanationState;el('result-state').hidden=s.explanationPhase==='ready';el('retry').hidden=!s.canRetryExplanation;el('explanation-error').hidden=!s.explanationError;el('explanation-error').textContent=s.explanationError??'';el('explanation-text').hidden=s.explanationText===undefined;if(el('explanation-text').textContent!==(s.explanationText??''))el('explanation-text').textContent=s.explanationText??'';el('detail').hidden=!s.detail;el('detail-text').textContent=s.detail??'';
});vscode.postMessage({type:'ready'});
</script></body></html>`;
}
