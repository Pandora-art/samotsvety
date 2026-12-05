#!/usr/bin/env node
/* Сквозной тест: лоток, сборка картинки, победа и сохранение прогресса. */
const { spawn } = require('child_process');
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

  const info = await js('({total:__game.level.total, filled:__game.board.filledCount, sorted:__game.sorter.sortedTotal, tray:__game.sorter.trayTotal, sections:__game.sorter.sectionCount, screen:document.querySelector(".screen.active").id, colors:__game.level.colorCount})');
  check('уровень открылся', info.screen === 'screen-game', info.screen);
  check('фигура из бусин', info.total > 150, info.total + ' бусин');
  check('все бусины на месте', info.filled === info.total);
  check('картинка ещё не собрана', info.sorted === 0);
  check('лоток пуст', info.tray === 0);
  check('показан лоток', (await js('document.querySelector("#sorter-grid") !== null')));
  check('показан прогресс частей фигуры',
    (await js('document.querySelector("#section-count").textContent')) ===
    ('0 / ' + info.sections + ' частей'));
  check('в палитре 4+ цвета', info.colors >= 4, info.colors);
  check('начальный лоток на 30 шариков',
    await js('__game.sorter.trayCapacity === 30'));

  await js('document.querySelector(\'[data-tool="expand-tray"]\').click(); true');
  await js('document.querySelector(\'[data-tool="expand-tray"]\').click(); true');
  await js('document.querySelector(\'[data-tool="expand-tray"]\').click(); true');
  check('усилитель бесплатно добавляет по 10 мест',
    await js('__game.sorter.trayCapacity === 60'));

  const matchingCell = await js(`(()=>{const g=__game;for(let i=0;i<g.level.total;i++){
    if(g.sorter.sourcePresent[i]&&g.sorter.colors[i]===g.level.cells[i].v)return i}return -1})()`);
  const matchingPoint = await js(`(()=>{const b=__game.board,c=__game.level.cells[${matchingCell}],r=b.canvas.getBoundingClientRect();
    return {x:r.left+b.cx+c.x*b.scale,y:r.top+b.cy+c.y*b.scale}})()`);
  const sortedBeforeArea = await js('__game.sorter.sortedTotal');
  await js('document.querySelector(\'[data-tool="area-sort"]\').click(); true');
  check('усилитель включает выбор области', await js('__game.selectingArea'));
  await tap(matchingPoint.x, matchingPoint.y);
  await sleep(100);
  const sortedAfterArea = await js('__game.sorter.sortedTotal');
  check('выбранные шарики перемещаются на верные места',
    sortedAfterArea > sortedBeforeArea &&
    sortedAfterArea - sortedBeforeArea <= Math.floor(info.total * 0.05));

  async function firstCell() {
    return js('(()=>{const g=__game;for(let i=0;i<g.level.total;i++){if(!g.board.filled[i])continue;const c=__M.findCluster(g.level,g.board.filled,i,undefined,g.sorter.colors);if(c.length>2&&g.sorter.collectableGroup(c).length>0)return i}return -1})()');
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
  check('снятая группа заполняет мозаику или остаётся в лотке',
    (await js('__game.sorter.sortedTotal + __game.sorter.trayTotal')) > 0);
  check('счётчик лотка показывает увеличенную вместимость',
    (await js('document.querySelector("#sort-count").textContent')) ===
    (await js('__game.sorter.trayTotal + " / 60"')));
  check('порядок бусин в лотке сохранён', await js(`(()=> {
    const shown = [...document.querySelectorAll('#sorter-grid .tray-marble')]
      .map((bead) => bead.style.getPropertyValue('--sort-color'));
    const expected = __game.sorter.tray
      .map((color) => __game.level.colors[color]);
    return JSON.stringify(shown) === JSON.stringify(expected);
  })()`));

  const sourceBeforeClear = await js('__game.sorter.sourceRemaining');
  const trayBeforeClear = await js('__game.sorter.trayTotal');
  await js('document.querySelector(\'[data-tool="clear-tray"]\').click(); true');
  check('очистка возвращает шарики на поле',
    await js(`__game.sorter.trayTotal === 0 &&
      __game.sorter.sourceRemaining === ${sourceBeforeClear + trayBeforeClear}`));

  /* добиваем уровень тапами по клеткам */
  let guard = 0;
  while (guard++ < 120) {
    const won = await js('document.querySelector("#modal-win").classList.contains("show")');
    if (won) break;
    const busy = await js('__game.busy');
    if (busy) { await sleep(90); continue; }
    const filled = await js('__game.board.filledCount');
    if (filled === 0) { await sleep(650); continue; }
    const i = await js('(()=>{const g=__game;let best=-1,bTray=Infinity,bFill=-1;const seen=new Uint8Array(g.level.total);for(let i=0;i<g.level.total;i++){if(!g.board.filled[i]||seen[i])continue;const c=__M.findCluster(g.level,g.board.filled,i,undefined,g.sorter.colors);for(const j of c)seen[j]=1;const movable=g.sorter.collectableGroup(c);if(!movable.length)continue;const tray=g.sorter.projectedTrayTotal(movable),fill=g.sorter.trayTotal+movable.length-tray;if(tray<bTray||(tray===bTray&&fill>bFill)){best=i;bTray=tray;bFill=fill}}return best})()');
    if (i < 0) { await sleep(100); continue; }
    const p = await cellXY(i);
    await tap(p.x, p.y); await sleep(210);
  }

  check('уровень пройден', await js('document.querySelector("#modal-win").classList.contains("show")'));
  check('лоток не превышает вместимость',
    await js('__game.sorter.trayTotal <= __game.sorter.trayCapacity'));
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
