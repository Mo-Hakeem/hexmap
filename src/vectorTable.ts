// Cortex-M vector table decoder (#30) — works on any ParsedImage whose
// lowest flash segment holds the table (standard bare-metal layout).
import { ParsedImage } from './parsers';

export interface VectorEntry {
  index: number; name: string; address: number; value: number;
  note?: string;
}
export interface VectorTable {
  baseAddress: number; entries: VectorEntry[]; warnings: string[];
}

const SYS_NAMES = [
  'Initial SP', 'Reset_Handler', 'NMI_Handler', 'HardFault_Handler',
  'MemManage_Handler', 'BusFault_Handler', 'UsageFault_Handler',
  'Reserved', 'Reserved', 'Reserved', 'Reserved',
  'SVC_Handler', 'DebugMon_Handler', 'Reserved', 'PendSV_Handler', 'SysTick_Handler',
];

function u32le(d: Uint8Array, o: number): number {
  return (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
}

export function decodeVectorTable(image: ParsedImage, maxVectors = 64): VectorTable {
  const warnings: string[] = [];
  const segs = image.segments;
  if (!segs.length) return { baseAddress: 0, entries: [], warnings: ['empty image'] };
  const baseSeg = segs[0];
  const base = baseSeg.addr;
  const bytes = baseSeg.data;
  const entries: VectorEntry[] = [];
  const n = Math.min(maxVectors, Math.floor(bytes.length / 4));
  for (let i = 0; i < n; i++) {
    const value = u32le(bytes, i * 4);
    let name: string;
    if (i < SYS_NAMES.length) name = SYS_NAMES[i];
    else name = `IRQ${i - 16}`;
    let note: string | undefined;
    if (i === 0) {
      note = (value & 0xF0000000) === 0x20000000
        ? 'SRAM initial stack pointer'
        : 'unexpected SP value';
      if (note === 'unexpected SP value') warnings.push(`initial SP 0x${value.toString(16)} not in SRAM range`);
    } else if (value === 0xFFFFFFFF) {
      note = 'unused (0xFFFFFFFF)';
    } else if ((value & 1) === 0) {
      note = 'handler addr not Thumb-bit set';
      warnings.push(`${name}: 0x${value.toString(16)} missing Thumb bit`);
    }
    entries.push({ index: i, name, address: base + i * 4, value, note });
  }
  if (bytes.length < 16 * 4) warnings.push('segment too small for full system vector table');
  return { baseAddress: base, entries, warnings };
}

export function vectorTableHtml(vt: VectorTable, title: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const rows = vt.entries.map((e) =>
    `<tr><td class="mono">${e.index}</td><td>${esc(e.name)}</td>
     <td class="mono">0x${e.address.toString(16).padStart(8, '0')}</td>
     <td class="mono">0x${e.value.toString(16).padStart(8, '0')}</td>
     <td>${esc(e.note ?? '')}</td></tr>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
 body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:12px;background:var(--vscode-editor-background)}
 h1{font-size:15px}.mono{font-family:var(--vscode-editor-font-family,monospace);font-size:11px}
 table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid var(--vscode-panel-border);padding:3px 8px;text-align:left}
 th{background:var(--vscode-sideBar-background)}.warn{color:var(--vscode-errorForeground)}
</style></head><body>
<h1>Vector Table — ${esc(title)} <span class="mono" style="opacity:.6">base 0x${vt.baseAddress.toString(16).padStart(8, '0')}</span></h1>
${vt.warnings.map((w) => `<div class="warn">⚠ ${esc(w)}</div>`).join('')}
<table><tr><th>#</th><th>Vector</th><th>Address</th><th>Value</th><th>Note</th></tr>${rows}</table>
</body></html>`;
}
