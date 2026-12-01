import { readFileSync } from 'node:fs';
const badges = [...readFileSync('README.md', 'utf8').matchAll(/^\[([a-z-]+-shield)\]: (https:\/\/\S+)$/gm)];
const results = await Promise.allSettled(badges.map(async ([, name, url]) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  const svg = await response.text();
  if (!svg.includes('<svg') || /retired badge|inaccessible|invalid badge|no status/i.test(svg))
    throw new Error(`${name}: no usable SVG badge`);
  console.log(`PASS: ${name}`);
}));
for (const result of results) if (result.status === 'rejected') {
  console.error(String(result.reason));
  process.exitCode = 1;
}
