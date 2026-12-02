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
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
<title>${leftName.replace(/&/g, '&amp;').replace(/</g, '&lt;')} &lt;-&gt; ${rightName.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; height: 100%; overflow: hidden;
    background: var(--vscode-editor-background, #1e1e1e);
    color: var(--vscode-editor-foreground, #d4d4d4);
    font-family: var(--vscode-editor-font-family, Consolas, 'Courier New', monospace);
    font-size: var(--vscode-editor-font-size, 12px);
    display: flex; flex-direction: column;
  }
  #toolbar {
    display: flex; gap: 8px; align-items: center; flex-wrap: wrap;
    padding: 6px 8px; flex: 0 0 auto;
    background: var(--vscode-editorWidget-background, #252526);
    border-bottom: 1px solid var(--vscode-panel-border, #3c3c3c);
  }
  #toolbar label { display: flex; gap: 4px; align-items: center; white-space: nowrap; }
  input[type="text"], select, button {
    background: var(--vscode-input-background, #3c3c3c);
    color: var(--vscode-input-foreground, #d4d4d4);
    border: 1px solid var(--vscode-input-border, #555);
    padding: 2px 6px; border-radius: 3px; font: inherit;
  }
  button { cursor: pointer; }
  button:hover { filter: brightness(1.15); }
  .find-group {
    display: inline-flex; gap: 4px; align-items: center;
    padding: 2px 6px; border-radius: 4px;
    border: 1px solid var(--vscode-panel-border, #3c3c3c);
    background: rgba(128, 128, 128, 0.08);
  }
  #search { width: 145px; }
  #gotoAddr { width: 92px; }
  #findCount, #diffPos { color: var(--vscode-descriptionForeground, #999); font-size: 11px; min-width: 38px; text-align: center; }
  .right { margin-left: auto; display: inline-flex; gap: 6px; align-items: center; font-size: 11px; flex-wrap: wrap; }
  .pill { padding: 1px 6px; border-radius: 3px; background: rgba(128, 128, 128, 0.14); }
  .pill-chg { background: rgba(210, 153, 34, 0.22); color: #e3b341; }
  .pill-del { background: var(--vscode-diffEditor-removedTextBackground, rgba(248, 81, 73, 0.24)); color: #ffa198; }
  .pill-add { background: var(--vscode-diffEditor-insertedTextBackground, rgba(46, 160, 67, 0.24)); color: #a5f3ab; }

  #splitWrap {
    flex: 1 1 auto; display: flex; min-height: 0; overflow: hidden;
    --left-pct: 50%;
  }
  .pane {
    overflow: auto; position: relative; overflow-anchor: none; min-width: 140px;
  }
  #leftPane { flex: 0 0 var(--left-pct); scrollbar-width: none; }
  #leftPane::-webkit-scrollbar:vertical { width: 0; }
  #rightPane { flex: 1 1 0; }
  #resizer {
    flex: 0 0 5px; cursor: col-resize;
    background: var(--vscode-panel-border, #3c3c3c);
    transition: background 0.12s;
  }
  #resizer:hover, #resizer.dragging {
    background: var(--vscode-focusBorder, #007fd4);
  }
  .pane-title {
    position: sticky; top: 0; left: 0; z-index: 3;
    padding: 4px 10px; font-weight: bold; display: flex; justify-content: space-between; gap: 8px;
    background: var(--vscode-editorGroupHeader-tabsBackground, #252526);
    border-bottom: 1px solid var(--vscode-panel-border, #3c3c3c);
    white-space: nowrap;
  }
  #leftPane .pane-title { color: #f48771; }
  #rightPane .pane-title { color: #89d185; }

  table.side-tbl { border-collapse: collapse; table-layout: fixed; min-width: 580px; width: 100%; }
  table.side-tbl th, table.side-tbl td {
    padding: 0 6px; height: 18px; line-height: 18px; white-space: pre; overflow: hidden; text-align: left;
  }
  table.side-tbl thead th {
    position: sticky; top: 25px; z-index: 2;
    background: var(--vscode-editor-background, #1e1e1e);
    color: var(--vscode-descriptionForeground, #888);
    font-weight: normal; border-bottom: 1px solid var(--vscode-panel-border, #3c3c3c);
  }
  .col-addr { width: 96px; }
  .col-ascii { width: 145px; }
  table.side-tbl.noascii .col-ascii,
  table.side-tbl.noascii td.ascii { display: none; }
  .addr { color: var(--vscode-textLink-foreground, #569cd6); }
  .hex { color: var(--vscode-debugTokenExpression-string, #ce9178); }
  .ascii { color: var(--vscode-debugTokenExpression-number, #b5cea8); }
  .b-tok { cursor: pointer; border-radius: 2px; }
  .b-tok:hover { outline: 1px solid var(--vscode-focusBorder, #007fd4); }
  .b-rem { background: var(--vscode-diffEditor-removedTextBackground, rgba(248, 81, 73, 0.28)); color: #ffa198; }
  .b-add { background: var(--vscode-diffEditor-insertedTextBackground, rgba(46, 160, 67, 0.28)); color: #a5f3ab; }
  .b-find { outline: 1px solid #e3b341; background: rgba(227, 179, 65, 0.30) !important; color: #fff !important; }
  .b-pad { opacity: 0.28; }
  tr.row-diff td { background: rgba(210, 153, 34, 0.06); }
  tr.row-cur td { background: rgba(0, 127, 212, 0.14); }
  tr.row-gap td { color: var(--vscode-descriptionForeground, #808080); font-style: italic; background: rgba(128,128,128,0.06); }
  .spacer td { height: 0; padding: 0; line-height: 0; font-size: 0; }
  #inspector {
    flex: 0 0 auto; padding: 5px 10px; font-size: 11px;
    background: var(--vscode-editorWidget-background, #252526);
    border-top: 1px solid var(--vscode-panel-border, #3c3c3c);
    display: flex; gap: 14px; align-items: center; flex-wrap: wrap;
  }
</style>
</head>
<body>
<div id="toolbar">
  <button id="prevDiff" type="button" title="Previous diff (Shift+F7)">&#9650; Prev Diff</button>
  <button id="nextDiff" type="button" title="Next diff (F7)">&#9660; Next Diff</button>
  <span id="diffPos">0/0</span>
  <label><input type="checkbox" id="onlyDiffs"> Only diffs</label>

  <div class="find-group">
    <label>Find <input id="search" type="text" placeholder="Hex bytes (e.g. 00 c5)"></label>
    <select id="findMode" title="Search mode">
      <option value="hex" selected>Hex</option>
      <option value="ascii">ASCII</option>
    </select>
    <select id="findScope" title="Which panel to search">
      <option value="both" selected>Both</option>
      <option value="left">Left</option>
      <option value="right">Right</option>
    </select>
    <button id="findPrev" type="button" title="Previous match (Shift+Enter)">&#9650;</button>
    <button id="findNext" type="button" title="Next match (Enter)">&#9660;</button>
    <span id="findCount"></span>
    <label title="Show only rows matching Find"><input type="checkbox" id="findFilter"> Filter</label>
  </div>

  <label>Cols
    <select id="colCount"><option value="8">8</option><option value="16" selected>16</option><option value="32">32</option></select>
  </label>
  <label><input type="checkbox" id="showAscii" checked> ASCII</label>
  <label>Goto <input id="gotoAddr" type="text" placeholder="0x0800"><button id="gotoBtn" type="button">Go</button></label>
  <label>Left Base <input id="leftBase" type="text" placeholder="0x0" style="width:88px"></label>
  <label>Right Base <input id="rightBase" type="text" placeholder="0x0" style="width:88px"></label>
  <label>Mask <input id="maskRanges" type="text" placeholder="0x8000000-0x8000100" style="width:150px" title="Ignore diff ranges: start-end or start+len, comma-separated (hex)"></label>
  <button id="maskApply" type="button" title="Apply ignore-mask ranges">Mask</button>
  <span class="right" id="stats"></span>
</div>

<div id="splitWrap">
  <div id="leftPane" class="pane">
    <div class="pane-title"><span id="leftTitle"></span><span id="leftMeta"></span></div>
    <table id="leftTbl" class="side-tbl">
      <thead><tr><th class="col-addr">Address</th><th class="col-hex">Left Bytes</th><th class="col-ascii">ASCII</th></tr></thead>
      <tbody id="leftBody">
        <tr id="lTop" class="spacer"><td colspan="3"></td></tr>
        <tr id="lBot" class="spacer"><td colspan="3"></td></tr>
      </tbody>
    </table>
  </div>
  <div id="resizer" title="Drag to resize panels (double-click to reset 50/50)"></div>
  <div id="rightPane" class="pane">
    <div class="pane-title"><span id="rightTitle"></span><span id="rightMeta"></span></div>
    <table id="rightTbl" class="side-tbl">
      <thead><tr><th class="col-addr">Address</th><th class="col-hex">Right Bytes</th><th class="col-ascii">ASCII</th></tr></thead>
      <tbody id="rightBody">
        <tr id="rTop" class="spacer"><td colspan="3"></td></tr>
        <tr id="rBot" class="spacer"><td colspan="3"></td></tr>
      </tbody>
    </table>
  </div>
</div>

<div id="inspector"><span style="color:#888;">Click any byte to compare Left vs Right values</span></div>
<script>
const DATA = ${payload};
const ROW_H = 18;
const OVERSCAN = 15;
let rowBytes = 16;
let onlyDiffs = false;
let findFilter = false;
let findMode = 'hex';
let findScope = 'both';
let findQ = '';
let ALL = [];
let vis = [];
let diffRows = [];
let diffCursor = -1;
let curRowVis = -1;
let findHits = []; // { addr, len, side: 'L' | 'R' }
let findHitSetL = new Set();
let findHitSetR = new Set();
let findCursor = -1;
let L_BASE = 0, R_BASE = 0;
let MASK_RANGES = [];
let lastStart = -1, lastEnd = -1, lastTotal = -1;

const splitWrap = document.getElementById('splitWrap');
const leftPane = document.getElementById('leftPane');
const rightPane = document.getElementById('rightPane');
const resizer = document.getElementById('resizer');
const leftTbl = document.getElementById('leftTbl');
const rightTbl = document.getElementById('rightTbl');
const leftBody = document.getElementById('leftBody');
const rightBody = document.getElementById('rightBody');
const lTop = document.getElementById('lTop'), lBot = document.getElementById('lBot');
const rTop = document.getElementById('rTop'), rBot = document.getElementById('rBot');
const statsEl = document.getElementById('stats');
const diffPosEl = document.getElementById('diffPos');
const inspectorEl = document.getElementById('inspector');
const searchEl = document.getElementById('search');
const findModeEl = document.getElementById('findMode');
const findScopeEl = document.getElementById('findScope');
const findFilterEl = document.getElementById('findFilter');
const findCountEl = document.getElementById('findCount');
const gotoAddrEl = document.getElementById('gotoAddr');
const leftBaseEl = document.getElementById('leftBase');
const rightBaseEl = document.getElementById('rightBase');

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function fmtAddr(a) { return '0x' + (a >>> 0).toString(16).toUpperCase().padStart(8, '0'); }
function hexOf(b) { return b.toString(16).padStart(2, '0'); }
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

let L_RAW = DATA.left.segments.map(s => ({ addr: s.addr >>> 0, bytes: b64ToBytes(s.b64) }));
let R_RAW = DATA.right.segments.map(s => ({ addr: s.addr >>> 0, bytes: b64ToBytes(s.b64) }));
let L_CHUNKS = [];
let R_CHUNKS = [];
function rebuildChunks() {
  // Keep raw (unbased) addresses; base is applied once by consumers.
  L_CHUNKS = L_RAW.map(s => ({ addr: s.addr >>> 0, bytes: s.bytes }));
  R_CHUNKS = R_RAW.map(s => ({ addr: s.addr >>> 0, bytes: s.bytes }));
}
rebuildChunks();

document.getElementById('leftTitle').textContent = 'LEFT: ' + DATA.left.fileName;
document.getElementById('leftMeta').textContent = DATA.left.format.toUpperCase() + ' • ' + DATA.left.stats.bytes.toLocaleString() + ' B';
document.getElementById('rightTitle').textContent = 'RIGHT: ' + DATA.right.fileName;
document.getElementById('rightMeta').textContent = DATA.right.format.toUpperCase() + ' • ' + DATA.right.stats.bytes.toLocaleString() + ' B';

function getByte(chunks, addr) {
  let lo = 0, hi = chunks.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const ch = chunks[mid];
    if (addr < ch.addr) hi = mid - 1;
    else if (addr >= ch.addr + ch.bytes.length) lo = mid + 1;
    else return ch.bytes[addr - ch.addr];
  }
  return null;
}
function parseBase(v) {
  const t = String(v || '').trim();
  if (!t) return 0;
  const n = /^0x/i.test(t) ? parseInt(t, 16) : (/^[0-9]+$/.test(t) && t.length > 8 ? parseInt(t, 10) : parseInt(t, 16));
  return Number.isFinite(n) ? (n >>> 0) : 0;
}
function getByteEff(chunks, addr, base) {
  const pa = addr - base;
  return pa < 0 ? null : getByte(chunks, pa >>> 0);
}

function buildDiffModel() {
  const rowSet = new Set();
  for (const [chunks, base] of [[L_CHUNKS, L_BASE], [R_CHUNKS, R_BASE]]) {
    for (const ch of chunks) {
      const start = (ch.addr + base) >>> 0;
      const end = Math.min(start + ch.bytes.length, 0x100000000);
      let a = start;
      while (a < end) {
        const aligned = (a - (a % rowBytes)) >>> 0;
        rowSet.add(aligned);
        const next = aligned + rowBytes;
        if (next > 0xFFFFFFFF) break;
        a = next;
      }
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
      const lb = getByteEff(L_CHUNKS, ba, L_BASE);
      const rb = getByteEff(R_CHUNKS, ba, R_BASE);
      lBytes.push(lb);
      rBytes.push(rb);
      if (isMasked(ba)) {
        states.push(0); same++;
      } else if (lb === null && rb === null) {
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

function searchChunks(chunks, pat, asciiMode, side, base, out) {
  for (const ch of chunks) {
    const b = ch.bytes;
    for (let i = 0; i <= b.length - pat.length; i++) {
      let ok = true;
      for (let k = 0; k < pat.length; k++) {
        let v = b[i + k];
        if (asciiMode && v >= 65 && v <= 90) v += 32;
        if (v !== pat[k]) { ok = false; break; }
      }
      if (ok) {
        out.push({ addr: (ch.addr + i + base) >>> 0, len: pat.length, side });
        if (out.length >= 2000) return;
      }
    }
  }
}

function computeFindHits() {
  findHits = [];
  findHitSetL = new Set();
  findHitSetR = new Set();
  findCursor = -1;
  if (!findQ) { findCountEl.textContent = ''; return; }

  let pat = null;
  let asciiMode = false;
  if (findMode === 'hex') {
    const cleanHex = findQ.replace(/\\s+/g, '');
    if (/^[0-9a-f]{2,}$/i.test(cleanHex) && cleanHex.length % 2 === 0) {
      pat = [];
      for (let i = 0; i < cleanHex.length; i += 2) pat.push(parseInt(cleanHex.substr(i, 2), 16));
    }
  } else {
    asciiMode = true;
    pat = Array.from(findQ).map(c => c.toLowerCase().charCodeAt(0));
  }

  if (pat && pat.length > 0) {
    if (findScope === 'both' || findScope === 'left') searchChunks(L_CHUNKS, pat, asciiMode, 'L', L_BASE, findHits);
    if ((findScope === 'both' || findScope === 'right') && findHits.length < 2000) searchChunks(R_CHUNKS, pat, asciiMode, 'R', R_BASE, findHits);
    findHits.sort((a, b) => a.addr - b.addr);
    for (const h of findHits) {
      const set = h.side === 'L' ? findHitSetL : findHitSetR;
      for (let k = 0; k < h.len; k++) set.add((h.addr + k) >>> 0);
    }
  }

  if (findHits.length > 0) {
    findCursor = 0;
    findCountEl.textContent = '1/' + findHits.length + (findHits.length >= 2000 ? '+' : '');
  } else {
    findCountEl.textContent = '0/0';
  }
}

function rowHasFindHit(rAddr) {
  for (let k = 0; k < rowBytes; k++) {
    const a = (rAddr + k) >>> 0;
    if (findHitSetL.has(a) || findHitSetR.has(a)) return true;
  }
  return false;
}

function applyFilter() {
  findMode = findModeEl.value === 'ascii' ? 'ascii' : 'hex';
  findScope = findScopeEl.value;
  findQ = findMode === 'hex' ? searchEl.value.trim().toLowerCase() : searchEl.value;
  findFilter = findFilterEl.checked;
  computeFindHits();

  vis = [];
  diffRows = [];
  for (let i = 0; i < ALL.length; i++) {
    const r = ALL[i];
    if (onlyDiffs && !r.hasDiff) continue;
    if (findFilter && findQ) {
      if (r.kind !== 'data' || !rowHasFindHit(r.addr)) continue;
    }
    if (r.hasDiff) diffRows.push(vis.length);
    vis.push(i);
  }
  diffCursor = diffRows.length ? 0 : -1;
  curRowVis = diffCursor >= 0 ? diffRows[0] : -1;
  diffPosEl.textContent = diffRows.length ? ('1/' + diffRows.length) : '0/0';
  lastStart = lastEnd = lastTotal = -1;
  renderWindow();
}

const lPool = [], rPool = [];
function ensurePools() {
  const needed = Math.max(20, Math.ceil((rightPane.clientHeight || 700) / ROW_H) + OVERSCAN * 2 + 4);
  while (lPool.length < needed) {
    const ltr = document.createElement('tr');
    ltr.innerHTML = '<td class="addr"></td><td class="hex"></td><td class="ascii"></td>';
    leftBody.insertBefore(ltr, lBot);
    lPool.push(ltr);

    const rtr = document.createElement('tr');
    rtr.innerHTML = '<td class="addr"></td><td class="hex"></td><td class="ascii"></td>';
    rightBody.insertBefore(rtr, rBot);
    rPool.push(rtr);
  }
}

function renderSide(bytes, states, isLeft, baseAddr) {
  const fSet = isLeft ? findHitSetL : findHitSetR;
  let h = '', a = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i], st = states[i];
    const addr = (baseAddr + i) >>> 0;
    const dCls = st === 1 ? (isLeft ? ' b-rem' : '') : st === 2 ? (!isLeft ? ' b-add' : '') : st === 3 ? (isLeft ? ' b-rem' : ' b-add') : '';
    const fCls = fSet.has(addr) ? ' b-find' : '';
    const cls = dCls + fCls;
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
  ensurePools();
  const total = vis.length;
  const scrollTop = rightPane.scrollTop;
  const start = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
  const end = Math.min(total, start + lPool.length);
  if (start === lastStart && end === lastEnd && total === lastTotal) return;
  lastStart = start; lastEnd = end; lastTotal = total;

  const topPx = (start * ROW_H) + 'px';
  const botPx = ((total - end) * ROW_H) + 'px';
  lTop.style.height = topPx; lBot.style.height = botPx;
  rTop.style.height = topPx; rBot.style.height = botPx;

  for (let i = 0; i < lPool.length; i++) {
    const ltr = lPool[i], rtr = rPool[i];
    const idx = start + i;
    if (idx >= end) { ltr.style.display = 'none'; rtr.style.display = 'none'; continue; }
    ltr.style.display = ''; rtr.style.display = '';
    const r = ALL[vis[idx]];
    const ltds = ltr.children, rtds = rtr.children;
    if (r.kind === 'gap') {
      ltr.className = 'row-gap'; rtr.className = 'row-gap';
      const msg = '... ' + (r.end - r.addr) + ' bytes gap ...';
      ltds[0].textContent = fmtAddr(r.addr); ltds[1].textContent = msg; ltds[2].textContent = '';
      rtds[0].textContent = fmtAddr(r.addr); rtds[1].textContent = msg; rtds[2].textContent = '';
    } else {
      const cls = (r.hasDiff ? 'row-diff' : '') + (idx === curRowVis ? ' row-cur' : '');
      ltr.className = cls; rtr.className = cls;
      const aStr = fmtAddr(r.addr);
      const [lh, la] = renderSide(r.lBytes, r.states, true, r.addr);
      const [rh, ra] = renderSide(r.rBytes, r.states, false, r.addr);
      ltds[0].textContent = aStr; ltds[1].innerHTML = lh; ltds[2].innerHTML = la;
      rtds[0].textContent = aStr; rtds[1].innerHTML = rh; rtds[2].innerHTML = ra;
    }
  }
}

function scrollToVisIdx(vIdx) {
  if (vIdx < 0 || vIdx >= vis.length) return;
  curRowVis = vIdx;
  const y = Math.max(0, vIdx * ROW_H - Math.floor(rightPane.clientHeight / 3));
  rightPane.scrollTop = y;
  leftPane.scrollTop = y;
  lastStart = -1;
  renderWindow();
}

function jumpToAddr(addr) {
  for (let i = 0; i < vis.length; i++) {
    const r = ALL[vis[i]];
    if (r.kind === 'data' && addr >= r.addr && addr < r.addr + rowBytes) {
      scrollToVisIdx(i);
      return;
    }
  }
}

function stepDiff(dir) {
  if (!diffRows.length) return;
  diffCursor = (diffCursor + dir + diffRows.length) % diffRows.length;
  diffPosEl.textContent = (diffCursor + 1) + '/' + diffRows.length;
  scrollToVisIdx(diffRows[diffCursor]);
}

function stepFind(dir) {
  if (!findHits.length) return;
  findCursor = (findCursor + dir + findHits.length) % findHits.length;
  findCountEl.textContent = (findCursor + 1) + '/' + findHits.length + (findHits.length >= 2000 ? '+' : '');
  jumpToAddr(findHits[findCursor].addr);
}

// Synchronized vertical scroll between Left and Right panes
let syncingScroll = false;
function syncScroll(src, dst) {
  if (syncingScroll) return;
  syncingScroll = true;
  if (dst.scrollTop !== src.scrollTop) dst.scrollTop = src.scrollTop;
  requestAnimationFrame(() => { syncingScroll = false; renderWindow(); });
}
leftPane.addEventListener('scroll', () => syncScroll(leftPane, rightPane));
rightPane.addEventListener('scroll', () => syncScroll(rightPane, leftPane));

// Draggable splitter between Left and Right panes
resizer.addEventListener('mousedown', (e) => {
  e.preventDefault();
  resizer.classList.add('dragging');
  const onMove = (ev) => {
    const rect = splitWrap.getBoundingClientRect();
    const pct = Math.max(15, Math.min(85, ((ev.clientX - rect.left) / rect.width) * 100));
    splitWrap.style.setProperty('--left-pct', pct.toFixed(2) + '%');
  };
  const onUp = () => {
    resizer.classList.remove('dragging');
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
});
resizer.addEventListener('dblclick', () => splitWrap.style.setProperty('--left-pct', '50%'));

document.getElementById('prevDiff').addEventListener('click', () => stepDiff(-1));
document.getElementById('nextDiff').addEventListener('click', () => stepDiff(1));
document.getElementById('onlyDiffs').addEventListener('change', (e) => { onlyDiffs = e.target.checked; applyFilter(); });
document.getElementById('colCount').addEventListener('change', (e) => { rowBytes = parseInt(e.target.value, 10); buildDiffModel(); applyFilter(); });
document.getElementById('showAscii').addEventListener('change', (e) => {
  const hide = !e.target.checked;
  leftTbl.classList.toggle('noascii', hide);
  rightTbl.classList.toggle('noascii', hide);
});
searchEl.addEventListener('input', applyFilter);
searchEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') stepFind(e.shiftKey ? -1 : 1); });
findModeEl.addEventListener('change', () => {
  searchEl.placeholder = findModeEl.value === 'hex' ? 'Hex bytes (e.g. 00 c5)' : 'ASCII text';
  applyFilter();
});
findScopeEl.addEventListener('change', applyFilter);
findFilterEl.addEventListener('change', applyFilter);
document.getElementById('findPrev').addEventListener('click', () => stepFind(-1));
document.getElementById('findNext').addEventListener('click', () => stepFind(1));

function doGoto() {
  const v = gotoAddrEl.value.trim();
  if (!v) return;
  const addr = parseInt(v.startsWith('0x') || v.startsWith('0X') ? v : ('0x' + v), 16);
  if (!Number.isNaN(addr)) jumpToAddr(addr >>> 0);
}
document.getElementById('gotoBtn').addEventListener('click', doGoto);
gotoAddrEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') doGoto(); });

const maskRangesEl = document.getElementById('maskRanges');

function parseMaskInput(text) {
  const ranges = [];
  for (const part of String(text || '').split(',')) {
    const t = part.trim();
    if (!t) continue;
    const dash = t.indexOf('-');
    const plus = t.indexOf('+');
    try {
      if (dash > 0) {
        const s = parseBase(t.slice(0, dash));
        const e = parseBase(t.slice(dash + 1));
        if (e >= s) ranges.push({ s: s >>> 0, e: (e + 1) >>> 0 });
      } else if (plus > 0) {
        const s = parseBase(t.slice(0, plus));
        const len = parseBase(t.slice(plus + 1));
        if (len > 0) ranges.push({ s: s >>> 0, e: (s + len) >>> 0 });
      } else {
        const s = parseBase(t);
        ranges.push({ s: s >>> 0, e: (s + 1) >>> 0 });
      }
    } catch { /* skip bad range */ }
  }
  ranges.sort((a, b) => a.s - b.s);
  return ranges;
}

function isMasked(addr) {
  for (const r of MASK_RANGES) {
    if (addr >= r.s && addr < r.e) return true;
    if (r.s > addr) break;
  }
  return false;
}

function applyMask() {
  MASK_RANGES = parseMaskInput(maskRangesEl.value);
  buildDiffModel();
  applyFilter();
}
document.getElementById('maskApply').addEventListener('click', applyMask);
maskRangesEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyMask(); });

function applyBases() {
  L_BASE = parseBase(leftBaseEl.value);
  R_BASE = parseBase(rightBaseEl.value);
  rebuildChunks();
  buildDiffModel();
  applyFilter();
}
leftBaseEl.addEventListener('change', applyBases);
rightBaseEl.addEventListener('change', applyBases);
leftBaseEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyBases(); });
rightBaseEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyBases(); });

window.addEventListener('keydown', (e) => {
  if (e.key === 'F7') { e.preventDefault(); stepDiff(e.shiftKey ? -1 : 1); }
});
new ResizeObserver(() => { lastStart = -1; renderWindow(); }).observe(rightPane);

splitWrap.addEventListener('click', (e) => {
  const tok = e.target.closest('.b-tok[data-addr]');
  if (!tok) return;
  const addr = parseInt(tok.dataset.addr, 10) >>> 0;
  const lb = getByteEff(L_CHUNKS, addr, L_BASE);
  const rb = getByteEff(R_CHUNKS, addr, R_BASE);
  const xor = (lb !== null && rb !== null) ? ('0x' + hexOf(lb ^ rb).toUpperCase()) : '-';
  inspectorEl.innerHTML =
    '<span>Addr: <strong style="color:#569cd6;">' + fmtAddr(addr) + '</strong></span>' +
    '<span>Left: <strong style="color:#f48771;">' + (lb !== null ? '0x' + hexOf(lb).toUpperCase() + ' (' + lb + ')' : 'missing') + '</strong></span>' +
    '<span>Right: <strong style="color:#89d185;">' + (rb !== null ? '0x' + hexOf(rb).toUpperCase() + ' (' + rb + ')' : 'missing') + '</strong></span>' +
    '<span>XOR: <strong>' + xor + '</strong></span>';
});

window.addEventListener('message', (e) => {
  const msg = e.data;
  if (!msg || msg.type !== 'update') return;
  if (msg.left) DATA.left = msg.left;
  if (msg.right) DATA.right = msg.right;
  L_RAW = DATA.left.segments.map(s => ({ addr: s.addr >>> 0, bytes: b64ToBytes(s.b64) }));
  R_RAW = DATA.right.segments.map(s => ({ addr: s.addr >>> 0, bytes: b64ToBytes(s.b64) }));
  rebuildChunks();
  document.getElementById('leftTitle').textContent = 'LEFT: ' + DATA.left.fileName;
  document.getElementById('leftMeta').textContent = DATA.left.format.toUpperCase() + ' • ' + DATA.left.stats.bytes.toLocaleString() + ' B';
  document.getElementById('rightTitle').textContent = 'RIGHT: ' + DATA.right.fileName;
  document.getElementById('rightMeta').textContent = DATA.right.format.toUpperCase() + ' • ' + DATA.right.stats.bytes.toLocaleString() + ' B';
  buildDiffModel();
  applyFilter();
});

buildDiffModel();
applyFilter();
</script>
</body>
</html>`;
}
