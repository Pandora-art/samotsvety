#!/usr/bin/env node
/* Скриншоты для README: node tools/shot.js — пишет в docs/screenshots/. */
const { spawnSync } = require('child_process');
const fs = require('fs');
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
fs.mkdirSync('docs/screenshots', { recursive: true });
const shots = [
  ['01-home', ''],
  ['02-game', 'level=100&play=70'],
  ['03-stages', 'screen=stages'],
  ['04-win', 'level=1&auto=1']
];
for (const [name, hash] of shots) {
  spawnSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-prefers-reduced-motion', '--window-size=560,1200',
    '--virtual-time-budget=' + (/auto=1/.test(hash) ? 90000 : 60000), '--run-all-compositor-stages-before-draw',
    '--screenshot=docs/screenshots/' + name + '.png', 'file://' + process.cwd() + '/index.html' + (hash ? '#' + hash : '')], { stdio: 'ignore' });
  console.log('готово', name);
}
