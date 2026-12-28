// Signs a second Cloudflare account in as the wrangler profile "skate".
// Uses a private browser window, so an account already signed in there is not picked up by mistake.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean), find = (p) => roots.map((r) => `${r}\\${p}`).find((f) => fs.existsSync(f));
const chrome = find('Google\\Chrome\\Application\\chrome.exe'), edge = find('Microsoft\\Edge\\Application\\msedge.exe');
const open = (url) => { const exe = chrome ?? edge; if (!exe) { console.log(`Open this in a private window:\n${url}`); return; } spawn(exe, [chrome ? '--incognito' : '--inprivate', url], { detached: true, stdio: 'ignore' }).unref(); };
if (process.argv.includes('--signup')) { open('https://dash.cloudflare.com/sign-up'); console.log('Opened Cloudflare sign-up in a private window.'); }
else {
  const w = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'auth', 'create', 'skate', '--browser=false'], { stdio: ['inherit', 'pipe', 'inherit'] }); let seen = '', done = false;
  w.stdout.on('data', (d) => { process.stdout.write(d); seen += d; const m = seen.match(/https:\/\/dash\.cloudflare\.com\/oauth2\/\S+(?=\s)/); if (m && !done) { done = true; open(m[0]); } }); w.on('exit', (c) => process.exit(c ?? 1));
}
