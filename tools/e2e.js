#!/usr/bin/env node
/* Сквозная проверка в настоящем Chrome (headless): страница сама играет уровни
   через те же обработчики, что и палец — pointer-тапы, перетаскивание, победа.
   Результат читаем из document.title (хуки #auto=1 и #ptest=1 в app.js). */
const { spawnSync } = require('child_process');
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const levels = (process.argv[2] || '1,32,45,600,1500').split(',').map(Number);
let failures = 0;

function run(hash) {
  const r = spawnSync(CHROME, ['--headless=new', '--disable-gpu', '--window-size=500,1070', '--virtual-time-budget=150000',
    '--dump-dom', 'file://' + process.cwd() + '/index.html#' + hash], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 240000 });
  const m = /<title>([^<]*)<\/title>/.exec(r.stdout || '');
  return m ? m[1] : '(нет title)';
}
function check(name, ok, info) { console.log((ok ? '  ok  ' : ' FAIL ') + name + ' — ' + info); if (!ok) failures++; }

for (const n of levels) {
  const t = run('level=' + n + '&auto=1');
  check('автоигра, уровень ' + n, /^AUTO win/.test(t), t);
}
for (const n of [1, 45]) {
  const t = run('level=' + n + '&ptest=1');
  const m = /tapped=(\d+) placed=(\d+) dragged=(\d+)/.exec(t);
  check('pointer-события, уровень ' + n, !!m && +m[1] > 0 && +m[2] > 0 && +m[3] > 0, t);
}
console.log(failures ? 'Есть ошибки: ' + failures : 'Сквозные проверки пройдены.');
process.exit(failures ? 1 : 0);
