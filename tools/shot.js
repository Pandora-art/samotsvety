#!/usr/bin/env node
/* Скриншот через Chrome DevTools Protocol с точной эмуляцией телефона.
   node tools/shot.js --url file:///.../index.html --out shot.png --w 390 --h 844 --dpr 3 [--wait 1200] [--eval "js"] */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_SANDBOX_ARGS = process.env.CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : [];
const PORT = 9333 + Math.floor(Math.random() * 200);

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : def;
}
const URL_ = arg('url');
const OUT = arg('out', 'shot.png');
const W = +arg('w', 390);
const H = +arg('h', 844);
const DPR = +arg('dpr', 3);
const WAIT = +arg('wait', 1100);
const EVAL = arg('eval', '');
const FULL = process.argv.includes('--full');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const profile = '/tmp/cdp-shot-' + PORT;
  const proc = spawn(CHROME, [
    ...CHROME_SANDBOX_ARGS,
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    '--allow-file-access-from-files', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, 'about:blank'
  ], { stdio: 'ignore' });

  let version = null;
  for (let i = 0; i < 60; i++) {
    try {
      version = await fetch('http://127.0.0.1:' + PORT + '/json/version').then((r) => r.json());
      break;
    } catch (e) { await sleep(200); }
  }
  if (!version) throw new Error('Chrome не запустился');

  const list = await fetch('http://127.0.0.1:' + PORT + '/json/list').then((r) => r.json());
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(JSON.stringify(msg.error))); else res(msg.result);
    }
  };
  const send = (method, params) => new Promise((res, rej) => {
    const mid = ++id;
    pending.set(mid, { res, rej });
    ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: W, height: H, deviceScaleFactor: DPR, mobile: true, screenWidth: W, screenHeight: H
  });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url: URL_ });
  await sleep(WAIT);

  if (EVAL) {
    const r = await send('Runtime.evaluate', { expression: EVAL, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) console.error('EVAL ERROR:', JSON.stringify(r.exceptionDetails).slice(0, 500));
    else console.log('EVAL:', JSON.stringify(r.result && r.result.value).slice(0, 300));
    await sleep(1100);
  }

  const shot = await send('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: !!FULL, fromSurface: true
  });
  fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
  console.log('saved', OUT, fs.statSync(OUT).size, 'bytes');
  ws.close();
  proc.kill('SIGKILL');
  await sleep(150);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
}

main().catch((e) => { console.error(e); process.exit(1); });
