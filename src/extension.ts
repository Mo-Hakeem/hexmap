import * as path from 'path';
import * as vscode from 'vscode';
import { parseImage, ParsedImage } from './parsers';
import { parseSymbolFile, SymbolEntry } from './symbols';
import { buildWebviewPayload, getWebviewContent } from './webview';
import { getDiffWebviewContent } from './diffWebview';
import { decodeVectorTable, vectorTableHtml } from './vectorTable';

async function openHexDiffPanel(
  leftUri: vscode.Uri,
  rightUri: vscode.Uri,
  leftImagePreloaded?: ParsedImage
): Promise<void> {
  const leftName = path.basename(leftUri.fsPath) || leftUri.fsPath;
  const rightName = path.basename(rightUri.fsPath) || rightUri.fsPath;
  const leftImg = leftImagePreloaded ?? parseImage(Buffer.from(await vscode.workspace.fs.readFile(leftUri)), leftUri.fsPath);
  const rightRaw = await vscode.workspace.fs.readFile(rightUri);
  const rightImg = parseImage(Buffer.from(rightRaw), rightUri.fsPath);
  const diffPanel = vscode.window.createWebviewPanel(
    'hexviewer.hexDiff',
    `${leftName} <-> ${rightName}`,
    vscode.ViewColumn.Active,
    { enableScripts: true, retainContextWhenHidden: true }
  );
  diffPanel.webview.html = getDiffWebviewContent(leftImg, leftName, rightImg, rightName);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const reload = async () => {
    try {
      const lRaw = await vscode.workspace.fs.readFile(leftUri);
      const rRaw = await vscode.workspace.fs.readFile(rightUri);
      const lImg = parseImage(Buffer.from(lRaw), leftUri.fsPath);
      const rImg = parseImage(Buffer.from(rRaw), rightUri.fsPath);
      void diffPanel.webview.postMessage({
        type: 'update',
        left: buildWebviewPayload(lImg, leftName),
        right: buildWebviewPayload(rImg, rightName),
      });
    } catch {
      // Ignore transient read/parse failures during rebuilds.
    }
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { void reload(); }, 250);
  };
  const leftWatch = vscode.workspace.createFileSystemWatcher(
    new vscode.RelativePattern(vscode.Uri.file(path.dirname(leftUri.fsPath)), path.basename(leftUri.fsPath))
  );
  const rightWatch = vscode.workspace.createFileSystemWatcher(
    new vscode.RelativePattern(vscode.Uri.file(path.dirname(rightUri.fsPath)), path.basename(rightUri.fsPath))
  );
  for (const w of [leftWatch, rightWatch]) {
    w.onDidChange(schedule);
    w.onDidCreate(schedule);
  }
  diffPanel.onDidDispose(() => {
    if (timer) clearTimeout(timer);
    leftWatch.dispose();
    rightWatch.dispose();
  });
}

class HexViewProvider implements vscode.CustomReadonlyEditorProvider {
  public static readonly viewType = 'hexviewer.hexView';

  public openCustomDocument(
    uri: vscode.Uri,
    _openContext: vscode.CustomDocumentOpenContext,
    _token: vscode.CancellationToken
  ): vscode.CustomDocument {
    return { uri, dispose: () => {} };
  }

  public async resolveCustomEditor(
    document: vscode.CustomDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    webviewPanel.webview.options = { enableScripts: true };
    const fsPath = document.uri.fsPath;
    const baseName = path.basename(fsPath) || fsPath;
    webviewPanel.title = `${baseName} (hex)`;

    let initialized = false;
    let currentImage: ParsedImage | undefined;
    const load = async () => {
      try {
        const bytes = await vscode.workspace.fs.readFile(document.uri);
        const image = parseImage(Buffer.from(bytes), fsPath);
        currentImage = image;
        if (!initialized) {
          initialized = true;
          webviewPanel.webview.html = getWebviewContent(image, baseName);
        } else {
          void webviewPanel.webview.postMessage({
            type: 'update',
            payload: buildWebviewPayload(image, baseName),
          });
        }
      } catch (err) {
        initialized = false;
        webviewPanel.webview.html = `<!DOCTYPE html><body style="font-family:sans-serif;padding:16px;color:#f48771">
          Failed to read file: ${String(err)}</body>`;
      }
    };

    await load();

    const msgSub = webviewPanel.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'copy' && typeof msg.text === 'string') {
        await vscode.env.clipboard.writeText(msg.text);
      } else if (msg.type === 'exportBin' && Array.isArray(msg.bytes)) {
        const defaultUri = vscode.Uri.file(
          fsPath.replace(/\.[^.]+$/, '') + (msg.suffix || '.slice.bin')
        );
        const target = await vscode.window.showSaveDialog({
          defaultUri,
          filters: { 'Binary files': ['bin'], 'All files': ['*'] },
        });
        if (target) {
          await vscode.workspace.fs.writeFile(target, Uint8Array.from(msg.bytes));
          void vscode.window.showInformationMessage(`Exported ${msg.bytes.length} bytes to ${target.fsPath}`);
        }
      } else if (msg.type === 'pickSymbols') {
        const picked = await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters: { 'Symbol file': ['map', 'elf', 'axf', 'out', 'o', 'su'], 'All files': ['*'] },
        });
        if (picked && picked[0]) {
          try {
            const raw = await vscode.workspace.fs.readFile(picked[0]);
            const symbols: SymbolEntry[] = parseSymbolFile(Buffer.from(raw), picked[0].fsPath);
            void webviewPanel.webview.postMessage({
              type: 'symbols',
              file: path.basename(picked[0].fsPath),
              symbols,
            });
            if (!symbols.length) void vscode.window.showWarningMessage('No symbols found in ' + picked[0].fsPath);
          } catch (err) {
            void vscode.window.showErrorMessage(`Failed to read symbol file: ${String(err)}`);
          }
        }
      } else if (msg.type === 'pickBaseline') {
        const picked = await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters: { 'Firmware Image': ['hex', 'ihex', 'h68', 'mot', 'srec', 's19', 's28', 's37', 'titxt', 'bin'] },
        });
        if (picked && picked[0]) {
          try {
            const leftImg = currentImage ?? parseImage(Buffer.from(await vscode.workspace.fs.readFile(document.uri)), fsPath);
            await openHexDiffPanel(document.uri, picked[0], leftImg);
          } catch (err) {
            void vscode.window.showErrorMessage(`Failed to compare files: ${String(err)}`);
          }
        }
      }
    });

    // Debounced reload on text edits or disk changes (e.g. .bin rebuilt by compiler)
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleLoad = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void load(); }, 250);
    };
    const changeSub = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() === document.uri.toString()) scheduleLoad();
    });
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(path.dirname(fsPath)), baseName)
    );
    watcher.onDidChange(scheduleLoad);
    watcher.onDidCreate(scheduleLoad);

    webviewPanel.onDidDispose(() => {
      if (timer) clearTimeout(timer);
      changeSub.dispose();
      watcher.dispose();
      msgSub.dispose();
    });
  }
}

function formatHexDump(bytes: Buffer, baseAddr: bigint): string {
  const lines: string[] = [];
  for (let i = 0; i < bytes.length; i += 16) {
    const chunk = bytes.subarray(i, Math.min(i + 16, bytes.length));
    const hex = [...chunk].map((b) => b.toString(16).padStart(2, '0')).join(' ');
    const asc = [...chunk].map((b) => (b >= 32 && b < 127) ? String.fromCharCode(b) : '.').join('');
    lines.push((baseAddr + BigInt(i)).toString(16).padStart(8, '0') + '  ' + hex.padEnd(47) + '  |' + asc + '|');
  }
  return lines.join('\n');
}

async function debugReadMemory(addr: bigint, count: number): Promise<Buffer> {
  const session = vscode.debug.activeDebugSession;
  if (!session) throw new Error('No active debug session');
  const res = await session.customRequest('readMemory', {
    memoryReference: '0x' + addr.toString(16),
    count,
  });
  const data = res && typeof res.data === 'string' ? res.data : '';
  if (!data) return Buffer.alloc(0);
  // DAP returns base64; tolerate plain hex text too.
  if (/^[0-9a-fA-F\s]+$/.test(data) && data.replace(/\s/g, '').length % 2 === 0 && !/^[A-Za-z0-9+/=]+$/.test(data)) {
    return Buffer.from(data.replace(/\s/g, ''), 'hex');
  }
  const b64 = Buffer.from(data, 'base64');
  return b64.length ? b64 : Buffer.alloc(0);
}

async function livePeek(): Promise<void> {
  const addrStr = await vscode.window.showInputBox({
    prompt: 'Memory address to read (hex, e.g. 0x20000000)',
    placeHolder: '0x20000000',
    validateInput: (v) => /^0x[0-9a-fA-F]+$/i.test(v.trim()) || /^[0-9a-fA-F]+$/.test(v.trim()) ? undefined : 'Enter a hex address',
  });
  if (!addrStr) return;
  const addr = BigInt(addrStr.trim().startsWith('0x') || addrStr.trim().startsWith('0X') ? addrStr.trim() : '0x' + addrStr.trim());
  const countStr = await vscode.window.showQuickPick(['64', '256', '1024', '4096'], { placeHolder: 'Bytes to read' });
  const count = countStr ? parseInt(countStr, 10) : 256;

  const panel = vscode.window.createWebviewPanel('hexviewer.livePeek', `Live @ 0x${addr.toString(16)}`, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  const state = { addr, count };

  const render = async () => {
    try {
      const bytes = await debugReadMemory(state.addr, state.count);
      const dump = bytes.length ? formatHexDump(bytes, state.addr) : '(no data — is the debug session paused?)';
      panel.webview.html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body{font-family:var(--vscode-editor-font-family,monospace);background:var(--vscode-editor-background);color:var(--vscode-editor-foreground);padding:12px;margin:0}
#bar{display:flex;gap:8px;align-items:center;margin-bottom:10px;font-family:var(--vscode-font-family)}
button{background:var(--vscode-button-background);color:var(--vscode-button-foreground);border:none;padding:4px 12px;cursor:pointer;border-radius:2px}
input{background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border);padding:3px 6px;font-family:monospace}
#meta{color:var(--vscode-descriptionForeground);font-size:12px;margin-bottom:8px}
pre{font-size:12px;line-height:1.4;white-space:pre;margin:0}
</style></head><body>
<div id="bar"><strong>Live Memory</strong><input id="addr" value="0x${addr.toString(16)}" size="12"><input id="count" value="${state.count}" size="7"><button id="go">Read</button><button id="refresh">Refresh</button><span id="meta"></span></div>
<pre id="dump"></pre>
<script>
const vscode = acquireVsCodeApi();
const dumpEl = document.getElementById('dump');
dumpEl.textContent = ${JSON.stringify(dump)};
document.getElementById('meta').textContent = ${JSON.stringify(bytes.length + ' bytes @ 0x' + addr.toString(16))};
document.getElementById('go').onclick = () => vscode.postMessage({type:'read', addr: document.getElementById('addr').value, count: parseInt(document.getElementById('count').value,10)});
document.getElementById('refresh').onclick = () => vscode.postMessage({type:'refresh'});
window.addEventListener('message', e => { if (e.data && e.data.dump !== undefined) { dumpEl.textContent = e.data.dump; document.getElementById('meta').textContent = e.data.meta; }});
</script></body></html>`;
    } catch (err) {
      panel.webview.html = `<!DOCTYPE html><body style="font-family:sans-serif;padding:16px;color:var(--vscode-errorForeground)">Live read failed: ${String(err)}</body>`;
    }
  };

  panel.webview.onDidReceiveMessage(async (msg) => {
    if (msg.type === 'refresh') { await render(); return; }
    if (msg.type === 'read') {
      try {
        const a = BigInt(String(msg.addr).startsWith('0x') ? msg.addr : '0x' + msg.addr);
        const c = Math.min(Math.max(parseInt(msg.count, 10) || 256, 1), 65536);
        state.addr = a; state.count = c;
        await render();
      } catch (err) {
        void vscode.window.showErrorMessage('Invalid address: ' + String(err));
      }
    }
  });

  await render();
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(HexViewProvider.viewType, new HexViewProvider(), {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand('hexviewer.livePeek', livePeek),
    vscode.commands.registerCommand('hexviewer.vectorTable', async () => {
      const uri = vscode.window.activeTextEditor?.document.uri
        ?? (await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters: { 'Firmware Image': ['hex', 'ihex', 'h68', 'mot', 'srec', 's19', 's28', 's37', 'titxt', 'bin'] },
        }))?.[0];
      if (!uri) return;
      const bytes = await vscode.workspace.fs.readFile(uri);
      const image = parseImage(Buffer.from(bytes), uri.fsPath);
      const vt = decodeVectorTable(image);
      const panel = vscode.window.createWebviewPanel(
        'hexmap.vectorTable', 'Vector Table', vscode.ViewColumn.One, {});
      panel.webview.html = vectorTableHtml(vt, path.basename(uri.fsPath));
    }),
    vscode.commands.registerCommand('hexviewer.compareSelected', async (clickedUri?: vscode.Uri, selectedUris?: vscode.Uri[]) => {
      try {
        if (selectedUris && selectedUris.length === 2) {
          await openHexDiffPanel(selectedUris[0], selectedUris[1]);
          return;
        }
        const filters = { 'Firmware Image': ['hex', 'ihex', 'h68', 'mot', 'srec', 's19', 's28', 's37', 'titxt', 'bin'] };
        if (clickedUri) {
          const picked = await vscode.window.showOpenDialog({ canSelectMany: false, filters, title: 'Select file to compare with' });
          if (picked && picked[0]) await openHexDiffPanel(clickedUri, picked[0]);
          return;
        }
        const picked = await vscode.window.showOpenDialog({ canSelectMany: true, filters, title: 'Select 2 files to compare in HexMap' });
        if (picked && picked.length >= 2) await openHexDiffPanel(picked[0], picked[1]);
      } catch (err) {
        void vscode.window.showErrorMessage(`Failed to compare files: ${String(err)}`);
      }
    })
  );
}

export function deactivate(): void {}
