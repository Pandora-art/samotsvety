#!/usr/bin/env node
/* Сквозной тест: лоток, сборка картинки, победа и сохранение прогресса. */
const { spawn } = require('child_process');
const M = require('../model.js');
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_SANDBOX_ARGS = process.env.CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : [];
const PORT = 9500 + Math.floor(Math.random() * 300);
const URL_ = 'file://' + process.cwd() + '/index.html#level=3';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(name, ok, extra) {
  console.log((ok ? '  ok  ' : ' FAIL ') + name + (extra ? ' — ' + extra : ''));
  if (!ok) failures++;
}

async function main() {
  const profile = '/tmp/e2e2-' + PORT;
  const proc = spawn(CHROME, [...CHROME_SANDBOX_ARGS, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--no-first-run', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
  let list = null;
  for (let i = 0; i < 60; i++) { try { list = await fetch('http://127.0.0.1:' + PORT + '/json/list').then(r => r.json()); break; } catch (e) { await sleep(200); } }
  if (!list) throw new Error('Chrome не запустился');
  const page = list.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
  };
  const send = (method, params) => new Promise((res, rej) => { const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
  const js = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' :: ' + expr.slice(0, 160));
    return r.result.value;
  };
  const tap = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
    await sleep(14);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
  };

  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url: URL_ }); await sleep(2200);

  const info = await js('({total:__game.level.total, filled:__game.board.filledCount, sorted:__game.sorter.sortedTotal, tray:__game.sorter.trayTotal, screen:document.querySelector(".screen.active").id, colors:__game.level.colorCount})');
  check('уровень открылся', info.screen === 'screen-game', info.screen);
  check('фигура из бусин', info.total > 150, info.total + ' бусин');
  check('все бусины на месте', info.filled === info.total);
  check('картинка ещё не собрана', info.sorted === 0);
  check('лоток пуст', info.tray === 0);
  check('показан лоток', (await js('document.querySelector("#sorter-grid") !== null')));
  check('показаны все 50 ячеек', (await js('document.querySelectorAll("#sorter-grid .tray-slot").length')) === M.TRAY_CAPACITY);
  check('в палитре 4+ цвета', info.colors >= 4, info.colors);

  async function firstCell() {
    return js('(()=>{const g=__game;for(let i=0;i<g.level.total;i++){if(!g.board.filled[i])continue;const c=__M.findCluster(g.level,g.board.filled,i,undefined,g.sorter.colors);if(c.length>2&&g.sorter.canCollect(c))return i}return -1})()');
  }
  async function cellXY(i) {
    return js(`(()=>{const b=__game.board,L=__game.level,c=L.cells[${i}],r=b.canvas.getBoundingClientRect();
      return {x:r.left+b.cx+c.x*b.scale, y:r.top+b.cy+c.y*b.scale};})()`);
  }

  const i0 = await firstCell();
  const p0 = await cellXY(i0);
  const before = await js('__game.board.filledCount');
  await tap(p0.x, p0.y); await sleep(320);
  const after = await js('__game.board.filledCount');
  check('тап снимает группу', after < before, 'снято ' + (before - after));
  check('шарики летят в лоток', (await js('document.querySelectorAll(".flying-marble").length')) > 0);
  check('ячейка принимает летящий шарик', (await js('document.querySelectorAll("#sorter-grid .tray-slot.receiving").length')) > 0);
  check('шарик не дублируется до прилёта', await js(`(()=>Array.from(document.querySelectorAll('#sorter-grid .tray-slot.receiving .tray-marble'))
    .every((bead)=>getComputedStyle(bead).opacity==='0'))()`));
  check('группа попала в лоток или картинку', (await js('__game.sorter.sortedTotal + __game.sorter.trayTotal')) > 0);
  check('счётчик лотка обновился', (await js('document.querySelector("#sort-count").textContent')) ===
    (await js('__game.sorter.trayTotal + " / " + __M.TRAY_CAPACITY')));
  check('ячейки лотка соответствуют модели', (await js('document.querySelectorAll("#sorter-grid .tray-slot.filled").length')) ===
    (await js('__game.sorter.trayTotal')));
  check('порядок бусин в лотке сохранён', await js(`(()=> {
    const shown = [...document.querySelectorAll('#sorter-grid .tray-marble')]
      .map((bead) => bead.style.getPropertyValue('--sort-color'));
    const expected = __game.sorter.tray.slice(0, __M.TRAY_CAPACITY)
      .map((color) => __game.level.colors[color]);
    return JSON.stringify(shown) === JSON.stringify(expected);
  })()`));

  const beforeShuffle = await js(`(()=> {
    const g=__game, counts=new Array(g.level.colorCount).fill(0);
    for(let i=0;i<g.level.total;i++) if(g.sorter.sourcePresent[i]) counts[g.sorter.colors[i]]++;
    return JSON.stringify({counts,tray:g.sorter.tray.slice()});
  })()`);
  await js('document.querySelector(\'[data-tool="shuffle"]\').click(); true');
  await sleep(120);
  check('перемешивание сохраняет шарики и лоток', await js(`(()=> {
    const g=__game, counts=new Array(g.level.colorCount).fill(0);
    for(let i=0;i<g.level.total;i++) if(g.sorter.sourcePresent[i]) counts[g.sorter.colors[i]]++;
    return JSON.stringify({counts,tray:g.sorter.tray}) === ${JSON.stringify(beforeShuffle)};
  })()`));
  await js('document.querySelector(\'[data-tool="restart"]\').click(); true');
  await sleep(160);

  /* подсказка */
  await js('document.querySelector(\'[data-tool="hint"]\').click(); true'); await sleep(160);
  check('подсказка подсвечивает группу', (await js('__game.board.hintCells && __game.board.hintCells.length')) > 0);

  /* добиваем уровень тапами по клеткам */
  let guard = 0;
  while (guard++ < 120) {
    const won = await js('document.querySelector("#modal-win").classList.contains("show")');
    if (won) break;
    const busy = await js('__game.busy');
    if (busy) { await sleep(90); continue; }
    const filled = await js('__game.board.filledCount');
    if (filled === 0) { await sleep(650); continue; }
    const i = await js('(()=>{const g=__game;let best=-1,size=0;const seen=new Uint8Array(g.level.total);for(let i=0;i<g.level.total;i++){if(!g.board.filled[i]||seen[i])continue;const c=__M.findCluster(g.level,g.board.filled,i,undefined,g.sorter.colors);for(const j of c)seen[j]=1;if(c.length>size&&g.sorter.canCollect(c)){best=i;size=c.length}}return best})()');
    if (i < 0) { await sleep(100); continue; }
    const p = await cellXY(i);
    await tap(p.x, p.y); await sleep(210);
  }

  check('уровень пройден', await js('document.querySelector("#modal-win").classList.contains("show")'));
  check('все шарики отсортированы', (await js('__game.sorter.isComplete()')) === true);
  check('звёзды начислены', (await js('__game.starsFor()')) >= 1);
  const saved = await js('(()=>{try{return JSON.parse(localStorage.getItem("kristally.v1")||"{}")}catch(e){return {}}})()');
  check('прогресс в localStorage', saved && saved.stars && Object.keys(saved.stars).length > 0);
  check('следующий уровень сохранён', saved && saved.current >= 4, saved && saved.current);
  check('нет ошибок в консоли', errors.length === 0, errors.slice(0, 2).join(' | '));

  console.log(failures ? ('\nПровалов: ' + failures) : '\nВсе проверки пройдены.');
  ws.close(); proc.kill('SIGKILL');
  await sleep(150);
  try { require('fs').rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  if (failures) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
