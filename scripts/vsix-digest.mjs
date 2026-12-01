import { createHash } from 'node:crypto';
import { readFileSync, appendFileSync, writeFileSync } from 'node:fs';
const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
const file = `${name}-${version}.vsix`;
const digest = createHash('sha256').update(readFileSync(file)).digest('hex');
if (process.argv.includes('--verify') &&
    (!/^[a-f0-9]{64}$/.test(process.env.EXPECTED_VSIX_SHA256 ?? '') || digest !== process.env.EXPECTED_VSIX_SHA256))
  throw new Error('Downloaded VSIX differs from the verified build artifact.');
if (process.argv.includes('--record')) writeFileSync(`${file}.sha256`, `${digest}  ${file}\n`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `sha256=${digest}\n`);
console.log(`${digest}  ${file}`);
