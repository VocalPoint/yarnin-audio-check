// Scans a folder for audio, asks Yarnin about each file, prints a table (and a GitHub step summary), and exits 1
// when a file uses a certified voice without a licence (or, with "any", when a file is not authentic and licensed).
//   node check-audio.mjs <folder> [unlicensed|any]     (VOCALPOINT_URL in the environment)
import fs from 'node:fs';
import path from 'node:path';
import { Yarnin } from './sdk/vocalpoint.js';

const AUDIO = /\.(wav|mp3|m4a|ogg|opus|flac|aac)$/i;
const SKIP = new Set(['node_modules', '.git']);

export function audioFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return SKIP.has(e.name) ? [] : audioFiles(p);
    return AUDIO.test(e.name) ? [p] : [];
  });
}

// unlicensed: only a certified voice heard without a licence fails; any: everything must be authentic and licensed.
export const fails = (r, mode) => (mode === 'any' ? r.licenceCheck?.status !== 'licensed' : ['no_vocalpoint_licence', 'licence_held_file_unrecorded', 'not_valid'].includes(r.licenceCheck?.status));

export async function checkFolder(vp, dir, mode = 'unlicensed') {
  const rows = [];
  for (const file of audioFiles(dir)) {
    const r = await vp.verify.audio(new Uint8Array(fs.readFileSync(file)));
    rows.push({ file, verdict: r.verdict, licence: r.licenceCheck?.status || 'no certified voice', fail: fails(r, mode) });
  }
  return rows;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const [dir = '.', mode = 'unlicensed'] = process.argv.slice(2);
  const rows = await checkFolder(new Yarnin({ baseUrl: process.env.VOCALPOINT_URL }), dir, mode);
  const table = ['| File | Verdict | Licence |', '| --- | --- | --- |', ...rows.map((r) => `| ${r.fail ? 'FAIL' : 'ok'} ${r.file} | ${r.verdict} | ${r.licence} |`)].join('\n');
  console.log(table);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Yarnin audio check\n\n${table}\n`);
  process.exit(rows.some((r) => r.fail) ? 1 : 0);
}
