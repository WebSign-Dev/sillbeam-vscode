import { SaxesParser } from "saxes";

export function graphExit(code: number): void {
  if (code === 3)
    throw new Error("Core graph usage or module selection failed (3)");
  if (code === 4) throw new Error("Core graph renderer or output failed (4)");
  if (![0, 1, 2].includes(code))
    throw new Error(`Unexpected graph exit code ${code}`);
}
/** Core SVG is rendered in an image context, never inserted into the webview DOM. */
export function validateSvg(svg: string): void {
  if (Buffer.byteLength(svg) > 16 * 1024 * 1024)
    throw new Error("Invalid SVG document");
  if (
    /<!DOCTYPE|<!ENTITY|<\?|<\s*(?:script|foreignObject|iframe|object|embed|image|audio|video)\b|\bon\w+\s*=|@import|(?:href|src)\s*=\s*["'](?!#)|url\s*\(\s*(?!["']?#)|javascript:|data:/i.test(
      svg.replace(/^\s*<\?xml[^?]*\?>/, ""),
    )
  )
    throw new Error("SVG contains active or external content");
  const parser = new SaxesParser({ xmlns: true });
  let rootSeen = false;
  parser.on("opentag", ({ local, uri }) => {
    if (rootSeen) return;
    if (local !== "svg" || uri !== "http://www.w3.org/2000/svg")
      throw new Error("Invalid SVG document");
    rootSeen = true;
  });
  parser.on("error", () => { throw new Error("Invalid SVG document"); });
  parser.write(svg).close();
}
export function graphHtml(svg: string): string {
  validateSvg(svg);
  const data = Buffer.from(svg).toString("base64");
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';"><style>body{color:var(--vscode-foreground);background:var(--vscode-editor-background);font-family:var(--vscode-font-family)}.canvas{overflow:auto;height:90vh}img{max-width:none}label{padding:8px;display:inline-block}#small:checked~.canvas img{width:75%}#fit:checked~.canvas img{width:100%}#large:checked~.canvas img{width:200%}</style></head><body><input type="radio" id="small" name="zoom"><label for="small">75%</label><input type="radio" id="fit" name="zoom" checked><label for="fit">100%</label><input type="radio" id="large" name="zoom"><label for="large">200%</label><div class="canvas" tabindex="0"><img alt="Sillbeam Core architecture" src="data:image/svg+xml;base64,${data}"></div></body></html>`;
}
