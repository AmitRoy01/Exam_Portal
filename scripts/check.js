'use strict';
// Syntax check of every JavaScript file of the project (npm run check). New files are picked up by themselves.
const { spawnSync } = require('node:child_process'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..'), skip = new Set(['node_modules', 'vendor', '.git', '.netlify', '.vercel']);
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => skip.has(e.name) ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []);
const files = walk(root); let bad = 0;
for (const f of files) { const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' }); if (r.status) { bad++; console.error(r.stderr); } }
console.log(`${files.length} files checked, ${bad} with syntax errors`); process.exit(bad ? 1 : 0);
