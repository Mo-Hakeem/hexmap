import * as path from 'path';
import * as vscode from 'vscode';
import { parseImage, ParsedImage } from './parsers';
import { parseSymbolFile, SymbolEntry } from './symbols';
import { buildWebviewPayload, getWebviewContent } from './webview';
import { getDiffWebviewContent } from './diffWebview';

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

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(HexViewProvider.viewType, new HexViewProvider(), {
      webviewOptions: { retainContextWhenHidden: true },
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
