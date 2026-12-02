export interface SymbolEntry {
  name: string;
  addr: number;
  size: number;
}

const MAX_SYMBOLS = 50000;

// Parses GNU/Keil/IAR-style .map symbol lines and minimal ELF symtabs.
export function parseSymbolFile(buf: Buffer, fileName: string): SymbolEntry[] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.elf') || buf.length > 52 && buf.readUInt32BE(0) === 0x7f454c46) {
    return parseElfSymbols(buf);
  }
  return parseMapSymbols(buf.toString('latin1'));
}

function parseMapSymbols(text: string): SymbolEntry[] {
  const out: SymbolEntry[] = [];
  const seen = new Set<string>();
  const addrRe = /0x([0-9a-fA-F]{4,16})/g;
  for (const line of text.split(/\r?\n/)) {
    if (out.length >= MAX_SYMBOLS) break;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(';') || trimmed.startsWith('#')) continue;
    // name = 0xADDR  or  0xADDR name  or  section.name 0xADDR size file
    let m = /^\s*([A-Za-z_.$][\w.$]*)\s*=\s*0x([0-9a-fA-F]+)/.exec(line);
    if (m) { push(out, seen, m[1], parseInt(m[2], 16)); continue; }
    m = /^\s*0x([0-9a-fA-F]+)\s+([A-Za-z_.$][\w.$]*)/.exec(line);
    if (m) { push(out, seen, m[2], parseInt(m[1], 16)); continue; }
    // generic: first hex addr on line + first plausible identifier token
    const am = addrRe.exec(line);
    if (!am) continue;
    const addr = parseInt(am[1], 16);
    if (addr === 0) continue;
    const tokens = line.split(/\s+/).filter(t => /^[A-Za-z_.$][\w.$]*$/.test(t) && !/^0x/i.test(t));
    const name = tokens[tokens.length - 1];
    if (name && name.length > 1 && name.length < 200) push(out, seen, name, addr);
  }
  return out;
}

function push(out: SymbolEntry[], seen: Set<string>, name: string, addr: number, size = 0) {
  const key = name + '@' + addr;
  if (seen.has(key) || out.length >= MAX_SYMBOLS) return;
  seen.add(key);
  out.push({ name, addr: addr >>> 0, size });
}

function parseElfSymbols(buf: Buffer): SymbolEntry[] {
  try {
    if (buf.length < 52 || buf.readUInt32BE(0) !== 0x7f454c46) return [];
    const is64 = buf[4] === 2;
    const le = buf[5] !== 2;
    const u16 = (o: number) => le ? buf.readUInt16LE(o) : buf.readUInt16BE(o);
    const u32 = (o: number) => le ? buf.readUInt32LE(o) : buf.readUInt32BE(o);
    const u64 = (o: number) => le ? Number(buf.readBigUInt64LE(o)) : Number(buf.readBigUInt64BE(o));
    const shoff = is64 ? u64(0x28) : u32(0x20);
    const shentsize = u16(is64 ? 0x3a : 0x2e);
    const shnum = u16(is64 ? 0x3c : 0x30);
    const shstrndx = u16(is64 ? 0x3e : 0x32);
    if (!shoff || !shnum || shnum > 4096) return [];
    const secs: { nameOff: number; type: number; off: number; size: number; link: number; entsize: number }[] = [];
    for (let i = 0; i < shnum; i++) {
      const b = shoff + i * shentsize;
      secs.push({
        nameOff: u32(b + 0),
        type: u32(b + (is64 ? 4 : 4)),
        off: is64 ? u64(b + 0x18) : u32(b + 0x10),
        size: is64 ? u64(b + 0x20) : u32(b + 0x14),
        link: u32(b + (is64 ? 0x28 : 0x18)),
        entsize: u64(b + (is64 ? 0x38 : 0x2c)),
      });
    }
    const shstr = secs[shstrndx];
    if (!shstr) return [];
    const cstr = (tabOff: number, off: number): string => {
      let e = buf.indexOf(0, tabOff + off);
      if (e < 0) e = buf.length;
      return buf.toString('latin1', tabOff + off, e);
    };
    const out: SymbolEntry[] = [];
    const seen = new Set<string>();
    for (const s of secs) {
      if ((s.type !== 2 && s.type !== 11) || !s.entsize || s.size === 0) continue;
      if (s.link >= secs.length) continue;
      const strSec = secs[s.link];
      const count = Math.floor(s.size / s.entsize);
      for (let i = 0; i < count && out.length < MAX_SYMBOLS; i++) {
        const b = s.off + i * s.entsize;
        if (b + s.entsize > buf.length) break;
        const nameOff = u32(b);
        if (!nameOff) continue;
        const name = cstr(strSec.off, nameOff);
        if (!name) continue;
        const value = is64 ? u64(b + 8) : u32(b + 4);
        const size = is64 ? u64(b + 16) : u32(b + 12);
        if (value === 0 && size === 0) continue;
        push(out, seen, name, value >>> 0, size);
      }
    }
    return out;
  } catch {
    return [];
  }
}
