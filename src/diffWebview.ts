import { ParsedImage } from './parsers';
import { buildWebviewPayload } from './webview';

export function getDiffWebviewContent(
  leftImg: ParsedImage,
  leftName: string,
  rightImg: ParsedImage,
  rightName: string
): string {
  const payload = JSON.stringify({
    left: buildWebviewPayload(leftImg, leftName),
    right: buildWebviewPayload(rightImg, rightName),
  }).replace(/<\//g, '<\\/');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
<style>
  :root { color-scheme: dark light; }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    font-family: var(--vscode-editor-font-family, 'Cascadia Code', Consolas, monospace);
    font-size: 12px;
    background: var(--vscode-editor-background, #1e1e1e);
    color: var(--vscode-editor-foreground, #d4d4d4);
    display: flex; flex-direction: column; overflow: hidden;
  }
  #toolbar {
    display: flex; gap: 8px; align-items: center; flex-wrap: wrap;
    padding: 6px 10px; flex: 0 0 auto;
    background: var(--vscode-editorWidget-background, #252526);
    border-bottom: 1px solid var(--vscode-panel-border, #3c3c3c);
  }
  button, select {
    background: var(--vscode-input-background, #3c3c3c);
    color: var(--vscode-input-foreground, #d4d4d4);
    border: 1px solid var(--vscode-input-border, #555);
    padding: 2px 8px; border-radius: 3px; font: inherit; cursor: pointer;
  }
  button:hover { filter: brightness(1.15); }
  .pill {
    display: inline-flex; align-items: center; gap: 4px;
    padding: 1px 6px; border-radius: 3px; font-size: 11px;
    background: rgba(128,128,128,0.14); border: 1px solid var(--vscode-panel-border, #3c3c3c);
  }
  .pill-chg { color: #d29922; border-color: rgba(210,153,34,0.45); }
  .pill-del { color: #f48771; border-color: rgba(248,81,73,0.45); }
  .pill-add { color: #89d185; border-color: rgba(46,160,67,0.45); }
  .right { margin-left: auto; display: inline-flex; gap: 6px; align-items: center; }
  #paneHeaders {
    display: grid; grid-template-columns: 1fr 1fr; flex: 0 0 auto;
    background: var(--vscode-editorWidget-background, #252526);
    border-bottom: 1px solid var(--vscode-panel-border, #3c3c3c);
    font-size: 11px; font-weight: 600;
  }
  .pane-hdr { padding: 4px 10px; display: flex; justify-content: space-between; }
  .pane-hdr:first-child { border-right: 1px solid var(--vscode-panel-border, #3c3c3c); color: #f48771; }
  .pane-hdr:last-child { color: #89d185; }
  #scroller { flex: 1 1 auto; overflow: auto; position: relative; overflow-anchor: none; }
  table.diff-tbl { width: 100%; border-collapse: collapse; table-layout: fixed; min-width: 1100px; }
  table.diff-tbl th, table.diff-tbl td {
    padding: 0 6px; height: 18px; line-height: 18px; white-space: pre; overflow: hidden; text-align: left;
  }
  thead th {
    position: sticky; top: 0; z-index: 1;
    background: var(--vscode-editor-background, #1e1e1e);
    color: var(--vscode-descriptionForeground, #888);
    font-weight: normal; border-bottom: 1px solid var(--vscode-panel-border, #3c3c3c);
  }
  .col-addr { width: 98px; }
  .col-hex { width: 390px; }
  .col-ascii { width: 145px; }
  .div-r { border-right: 2px solid var(--vscode-panel-border, #444); }
  .addr { color: var(--vscode-textLink-foreground, #569cd6); }
  .hex { color: var(--vscode-debugTokenExpression-string, #ce9178); }
  .ascii { color: var(--vscode-debugTokenExpression-number, #b5cea8); }
  .b-tok { cursor: pointer; border-radius: 2px; }
  .b-tok:hover { outline: 1px solid var(--vscode-focusBorder, #007fd4); }
  .b-rem { background: var(--vscode-diffEditor-removedTextBackground, rgba(248, 81, 73, 0.28)); color: #ffa198; }
  .b-add { background: var(--vscode-diffEditor-insertedTextBackground, rgba(46, 160, 67, 0.28)); color: #a5f3ab; }
  .b-pad { opacity: 0.28; }
  tr.row-diff td { background: rgba(210, 153, 34, 0.06); }
  tr.row-cur td { outline: 1px solid var(--vscode-focusBorder, #007fd4); }
  tr.row-gap td { color: var(--vscode-descriptionForeground, #808080); font-style: italic; background: rgba(128,128,128,0.06); }
  #topSpacer td, #botSpacer td { height: 0; padding: 0; line-height: 0; font-size: 0; }
  #inspector {
    flex: 0 0 auto; padding: 5px 10px; font-size: 11px;
    background: var(--vscode-editorWidget-background, #252526);
    border-top: 1px solid var(--vscode-panel-border, #3c3c3c);
    display: flex; gap: 14px; align-items: center;
  }
</style>
</head>
<body>
<div id="toolbar">
  <button id="prevDiff" type="button">&#9650; Prev Diff</button>
  <button id="nextDiff" type="button">&#9660; Next Diff</button>
  <span id="diffPos" class="muted">0/0</span>
  <label><input type="checkbox" id="onlyDiffs"> Only diffs</label>
  <label>Cols
    <select id="colCount"><option value="8">8</option><option value="16" selected>16</option></select>
  </label>
  <span class="right" id="stats"></span>
</div>
<div id="paneHeaders">
  <div class="pane-hdr"><span id="leftTitle"></span><span id="leftMeta"></span></div>
  <div class="pane-hdr"><span id="rightTitle"></span><span id="rightMeta"></span></div>
</div>
<div id="scroller">
  <table class="diff-tbl">
    <thead>
      <tr>
        <th class="col-addr">Address</th><th class="col-hex">Left Bytes</th><th class="col-ascii div-r">ASCII</th>
        <th class="col-addr">Address</th><th class="col-hex">Right Bytes</th><th class="col-ascii">ASCII</th>
      </tr>
    </thead>
    <tbody id="body">
      <tr id="topSpacer"><td colspan="6"></td></tr>
      <tr id="botSpacer"><td colspan="6"></td></tr>
    </tbody>
  </table>
</div>
<div id="inspector"><span style="color:#888;">Click any byte to compare Left vs Right values</span></div>
<script>
const DATA = ${payload};
const ROW_H = 18;
const OVERSCAN = 15;
let rowBytes = 16;
let onlyDiffs = false;
let ALL = [];
let vis = [];
let diffRows = [];
let diffCursor = -1;
let lastStart = -1, lastEnd = -1, lastTotal = -1;

const scroller = document.getElementById('scroller');
const body = document.getElementById('body');
const topSpacer = document.getElementById('topSpacer');
const botSpacer = document.getElementById('botSpacer');
const statsEl = document.getElementById('stats');
const diffPosEl = document.getElementById('diffPos');
const inspectorEl = document.getElementById('inspector');

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function fmtAddr(a) { return '0x' + (a >>> 0).toString(16).toUpperCase().padStart(8, '0'); }
function hexOf(b) { return b.toString(16).padStart(2, '0'); }
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

const L_CHUNKS = DATA.left.segments.map(s => ({ addr: s.addr >>> 0, bytes: b64ToBytes(s.b64) }));
const R_CHUNKS = DATA.right.segments.map(s => ({ addr: s.addr >>> 0, bytes: b64ToBytes(s.b64) }));

document.getElementById('leftTitle').textContent = 'LEFT: ' + DATA.left.fileName;
document.getElementById('leftMeta').textContent = DATA.left.format.toUpperCase() + ' • ' + DATA.left.stats.bytes.toLocaleString() + ' B';
document.getElementById('rightTitle').textContent = 'RIGHT: ' + DATA.right.fileName;
document.getElementById('rightMeta').textContent = DATA.right.format.toUpperCase() + ' • ' + DATA.right.stats.bytes.toLocaleString() + ' B';

function getByte(chunks, addr) {
  for (const ch of chunks) {
    if (addr >= ch.addr && addr < ch.addr + ch.bytes.length) return ch.bytes[addr - ch.addr];
  }
  return null;
}

function buildDiffModel() {
  // Collect sorted unique row-aligned addresses from both images
  const rowSet = new Set();
  for (const ch of L_CHUNKS.concat(R_CHUNKS)) {
    let a = ch.addr;
    const end = ch.addr + ch.bytes.length;
    while (a < end) {
      const aligned = (a - (a % rowBytes)) >>> 0;
      rowSet.add(aligned);
      a = aligned + rowBytes;
    }
  }
  const addrs = Array.from(rowSet).sort((a, b) => a - b);
  ALL = [];
  let changed = 0, removed = 0, added = 0, same = 0;

  for (let i = 0; i < addrs.length; i++) {
    const a = addrs[i];
    if (i > 0 && a > addrs[i - 1] + rowBytes) {
      ALL.push({ kind: 'gap', addr: addrs[i - 1] + rowBytes, end: a, hasDiff: false });
    }
    const lBytes = [], rBytes = [], states = [];
    let hasDiff = false;
    for (let k = 0; k < rowBytes; k++) {
      const ba = (a + k) >>> 0;
      const lb = getByte(L_CHUNKS, ba);
      const rb = getByte(R_CHUNKS, ba);
      lBytes.push(lb);
      rBytes.push(rb);
      if (lb === null && rb === null) {
        states.push(0);
      } else if (lb !== null && rb === null) {
        states.push(1); removed++; hasDiff = true;
      } else if (lb === null && rb !== null) {
        states.push(2); added++; hasDiff = true;
      } else if (lb !== rb) {
        states.push(3); changed++; hasDiff = true;
      } else {
        states.push(0); same++;
      }
    }
    ALL.push({ kind: 'data', addr: a, lBytes, rBytes, states, hasDiff });
  }

  statsEl.innerHTML =
    '<span class="pill pill-chg">Changed: ' + changed.toLocaleString() + ' B</span>' +
    '<span class="pill pill-del">Only Left: ' + removed.toLocaleString() + ' B</span>' +
    '<span class="pill pill-add">Only Right: ' + added.toLocaleString() + ' B</span>' +
    '<span class="pill">Same: ' + same.toLocaleString() + ' B</span>';
}

function applyFilter() {
  vis = [];
  diffRows = [];
  for (let i = 0; i < ALL.length; i++) {
    if (onlyDiffs && !ALL[i].hasDiff) continue;
    if (ALL[i].hasDiff) diffRows.push(vis.length);
    vis.push(i);
  }
  diffCursor = diffRows.length ? 0 : -1;
  diffPosEl.textContent = diffRows.length ? ('1/' + diffRows.length) : '0/0';
  lastStart = lastEnd = lastTotal = -1;
  renderWindow();
}

const pool = [];
function ensurePool() {
  const needed = Math.max(20, Math.ceil((scroller.clientHeight || 700) / ROW_H) + OVERSCAN * 2 + 4);
  while (pool.length < needed) {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td class="addr"></td><td class="hex"></td><td class="ascii div-r"></td><td class="addr"></td><td class="hex"></td><td class="ascii"></td>';
    body.insertBefore(tr, botSpacer);
    pool.push(tr);
  }
}

function renderSide(bytes, states, isLeft, baseAddr) {
  let h = '', a = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i], st = states[i];
    const cls = st === 1 ? (isLeft ? ' b-rem' : '') : st === 2 ? (!isLeft ? ' b-add' : '') : st === 3 ? (isLeft ? ' b-rem' : ' b-add') : '';
    const addr = (baseAddr + i) >>> 0;
    if (b === null) {
      h += '<span class="b-pad">..</span>';
      a += ' ';
    } else {
      h += '<span class="b-tok' + cls + '" data-addr="' + addr + '">' + hexOf(b) + '</span>';
      const ch = (b >= 0x20 && b < 0x7f) ? esc(String.fromCharCode(b)) : '.';
      a += cls ? '<span class="' + cls.trim() + '">' + ch + '</span>' : ch;
    }
    if (i < bytes.length - 1) h += (i % 8 === 7) ? '  ' : ' ';
  }
  return [h, a];
}

function renderWindow() {
  ensurePool();
  const total = vis.length;
  const start = Math.max(0, Math.floor(scroller.scrollTop / ROW_H) - OVERSCAN);
  const end = Math.min(total, start + pool.length);
  if (start === lastStart && end === lastEnd && total === lastTotal) return;
  lastStart = start; lastEnd = end; lastTotal = total;

  topSpacer.style.height = (start * ROW_H) + 'px';
  botSpacer.style.height = ((total - end) * ROW_H) + 'px';

  for (let i = 0; i < pool.length; i++) {
    const tr = pool[i];
    const idx = start + i;
    if (idx >= end) { tr.style.display = 'none'; continue; }
    tr.style.display = '';
    const r = ALL[vis[idx]];
    const tds = tr.children;
    if (r.kind === 'gap') {
      tr.className = 'row-gap';
      const msg = '... ' + (r.end - r.addr) + ' bytes gap ...';
      tds[0].textContent = fmtAddr(r.addr); tds[1].textContent = msg; tds[2].textContent = '';
      tds[3].textContent = fmtAddr(r.addr); tds[4].textContent = msg; tds[5].textContent = '';
    } else {
      const isCur = diffCursor >= 0 && diffRows[diffCursor] === idx;
      tr.className = (r.hasDiff ? 'row-diff' : '') + (isCur ? ' row-cur' : '');
      const aStr = fmtAddr(r.addr);
      const [lh, la] = renderSide(r.lBytes, r.states, true, r.addr);
      const [rh, ra] = renderSide(r.rBytes, r.states, false, r.addr);
      tds[0].textContent = aStr; tds[1].innerHTML = lh; tds[2].innerHTML = la;
      tds[3].textContent = aStr; tds[4].innerHTML = rh; tds[5].innerHTML = ra;
    }
  }
}

function stepDiff(dir) {
  if (!diffRows.length) return;
  diffCursor = (diffCursor + dir + diffRows.length) % diffRows.length;
  diffPosEl.textContent = (diffCursor + 1) + '/' + diffRows.length;
  scroller.scrollTop = Math.max(0, diffRows[diffCursor] * ROW_H - Math.floor(scroller.clientHeight / 3));
  lastStart = -1;
  renderWindow();
}

document.getElementById('prevDiff').addEventListener('click', () => stepDiff(-1));
document.getElementById('nextDiff').addEventListener('click', () => stepDiff(1));
document.getElementById('onlyDiffs').addEventListener('change', (e) => { onlyDiffs = e.target.checked; applyFilter(); });
document.getElementById('colCount').addEventListener('change', (e) => { rowBytes = parseInt(e.target.value, 10); buildDiffModel(); applyFilter(); });
scroller.addEventListener('scroll', () => requestAnimationFrame(renderWindow));
new ResizeObserver(() => { lastStart = -1; renderWindow(); }).observe(scroller);

body.addEventListener('click', (e) => {
  const tok = e.target.closest('.b-tok[data-addr]');
  if (!tok) return;
  const addr = parseInt(tok.dataset.addr, 10) >>> 0;
  const lb = getByte(L_CHUNKS, addr);
  const rb = getByte(R_CHUNKS, addr);
  const xor = (lb !== null && rb !== null) ? ('0x' + hexOf(lb ^ rb).toUpperCase()) : '-';
  inspectorEl.innerHTML =
    '<span>Addr: <strong style="color:#569cd6;">' + fmtAddr(addr) + '</strong></span>' +
    '<span>Left: <strong style="color:#f48771;">' + (lb !== null ? '0x' + hexOf(lb).toUpperCase() + ' (' + lb + ')' : 'missing') + '</strong></span>' +
    '<span>Right: <strong style="color:#89d185;">' + (rb !== null ? '0x' + hexOf(rb).toUpperCase() + ' (' + rb + ')' : 'missing') + '</strong></span>' +
    '<span>XOR: <strong>' + xor + '</strong></span>';
});

buildDiffModel();
applyFilter();
</script>
</body>
</html>`;
}
