import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import MarkdownIt from "markdown-it";
import ts from "typescript";
const md = new MarkdownIt({ html: true });
const root = process.cwd();
const manifest = JSON.parse(fs.readFileSync('package.json'));
const homepagePages = new Set(['README.md', 'README.de.md', path.join('docs', 'README.md')]);
const formerHomepageHosts = new Set(['sillbeam.dev', 'getsillbeam.websign.de']);
assert.equal(manifest.homepage, 'https://www.sillbeam.dev/', 'Package homepage must use the canonical Sillbeam URL');
function walk(dir) {
 return fs.readdirSync(dir, {withFileTypes:true}).flatMap(entry => {
  const file=path.join(dir,entry.name);
  return entry.isDirectory() ? walk(file) : [file];
 });
}
const files = [...fs.readdirSync('.').filter(file=>file.endsWith('.md')), ...walk('docs').filter(file=>file.endsWith('.md'))];
let links=0;
const external = new Set();
for(const file of files) {
 const source = fs.readFileSync(file,'utf8');
 const targets=[];
 const tokens=md.parse(source,{});
 function inspect(tokens) {
  for(const token of tokens) {
   if(token.type==='link_open') targets.push(token.attrGet('href'));
   if(token.type==='image') targets.push(token.attrGet('src'));
   if(token.type==='html_block'||token.type==='html_inline') {
    for(const match of token.content.matchAll(/(?:src|href)="([^"]+)"/g)) targets.push(match[1]);
   }
   if(token.children) inspect(token.children);
  }
 }
 inspect(tokens);
 if (homepagePages.has(file)) {
  assert.ok(targets.includes(manifest.homepage), `${file}: missing canonical Sillbeam homepage link`);
  assert.ok(!targets.some(target => /^https?:/.test(target) && formerHomepageHosts.has(new URL(target).hostname)),
   `${file}: links to a former Sillbeam homepage host`);
 }
 for(const target of targets) {
  if(/^https?:/.test(target)) { external.add(target); continue; }
  if(/^(?:mailto:|#)/.test(target)) continue;
  const local = decodeURIComponent(target.split('#')[0]);
  const resolved = path.resolve(path.dirname(file),local);
  assert.ok(resolved.startsWith(root+path.sep), `${file}: target escapes repository: ${target}`);
  assert.ok(fs.existsSync(resolved),`${file}: missing target ${target}`);
  links++;
 }
 assert.ok(md.render(source).trim(), `${file}: empty rendered Markdown`);
}
const keys = Object.keys(manifest.contributes.configuration.properties);
for(const name of ['README.md','README.de.md']) {
 const source = fs.readFileSync(name,'utf8');
 const table=source.split('\n').filter(line=>line.startsWith('| `sillbeam.'));
 assert.equal(table.length, keys.length,`${name}: settings count`);
 for(const key of keys) {
  const row=table.find(line=>line.startsWith(`| \`${key}\` |`));
  assert.ok(row,`${name}: missing setting ${key}`);
  assert.equal(row.split('|')[2].trim(), `\`${JSON.stringify(manifest.contributes.configuration.properties[key].default)}\``,`${name}: incorrect default for ${key}`);
 }
 assert.ok(source.includes(`https://marketplace.visualstudio.com/items?itemName=${manifest.publisher}.${manifest.name}`));
 assert.ok(source.includes('resources/icon.png'));
}
for(const [a,b] of [['package.nls.json','package.nls.de.json'],['l10n/bundle.l10n.json','l10n/bundle.l10n.de.json']]) {
 assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(a))).sort(),Object.keys(JSON.parse(fs.readFileSync(b))).sort(),`${a}: translation key parity`);
}
const labels=JSON.parse(fs.readFileSync('package.nls.json'));
for(const match of JSON.stringify(manifest).matchAll(/%([^%]+)%/g)) assert.ok(Object.hasOwn(labels, match[1]),`missing manifest label ${match[1]}`);
const en=JSON.parse(fs.readFileSync('l10n/bundle.l10n.json'));
const de=JSON.parse(fs.readFileSync('l10n/bundle.l10n.de.json'));
const config = ts.parseJsonConfigFileContent(JSON.parse(fs.readFileSync('tsconfig.json')),ts.sys,'.');
const literals = new Set();
for(const file of config.fileNames.filter(file=>file.startsWith('src/'))) {
 const source=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
 function inspect(node) {
  if(ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node)) literals.add(node.text);
  if(ts.isCallExpression(node)&&['t','vscode.l10n.t','label'].includes(node.expression.getText(source))) {
   const first=node.arguments[0];
   if(first&&ts.isStringLiteral(first)) assert.ok(Object.hasOwn(en,first.text),`${file}: missing runtime translation ${first.text}`);
  }
  ts.forEachChild(node,inspect);
 }
 inspect(source);
}
for(const key of Object.keys(en)) {
 assert.ok(literals.has(key),`unused runtime translation: ${key}`);
 assert.equal(en[key],key,`English source key mismatch: ${key}`);
 const placeholders = value => [...value.matchAll(/\{\d+\}/g)].map(match=>match[0]).sort();
 assert.deepEqual(placeholders(en[key]),placeholders(de[key]),`translation placeholders: ${key}`);
}
for(const file of ['.vscode/launch.json','.vscode/tasks.json','package-lock.json']) JSON.parse(fs.readFileSync(file));
const lock = JSON.parse(fs.readFileSync('package-lock.json'));
assert.equal(lock.name,manifest.name);
assert.equal(lock.version,manifest.version);
assert.equal(lock.packages[''].version,manifest.version);
assert.deepEqual(lock.packages[''].dependencies,manifest.dependencies);
assert.deepEqual(lock.packages[''].devDependencies,manifest.devDependencies);
const repository = manifest.repository.url.replace(/\.git$/, '');
assert.equal(manifest.bugs.url, `${repository}/issues`);
console.log(`PASS: ${files.length} Markdown files rendered; ${links} local file/image targets exist.`);
console.log(`PASS: all ${keys.length} settings/defaults agree in both READMEs; manifest labels, runtime translations (${Object.keys(en).length} keys), placeholders, lockfile and editor configs agree.`);
console.log('External URLs are checked structurally; availability is not a required CI dependency.');
