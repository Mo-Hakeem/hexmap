# HexMap — Code & Feature Review (`v0.4.2`)

A technical review of the current HexMap extension (`hex_viewer_ext` v0.4.2) covering **code/UX findings** and **recommended new features**.

---

## 1. Findings (Bugs, Edge Cases & Improvements)

### 1.0a Hex search with spaces (`01 99 ff`) always returns `0/0` (In Progress — P0)
- **Where:** `src/webview.ts` (`computeFindHits`, line 969)
- **Root Cause:** `webview.ts` builds the webview HTML inside a TypeScript template literal (`` `...` ``), and line 969 is written as:
  ```js
  const cleanHex = q.replace(/\s+/g, '');
  ```
  Because `\s` is not double-escaped (`\\s`), TypeScript compiles it into the browser `<script>` as `q.replace(/s+/g, '')` (stripping the letter `s` instead of whitespace). Any space-separated hex query such as `01 99 ff` retains its spaces, fails `/^[0-9a-f]{2,}$/i.test(cleanHex)`, and returns `0/0`. *(Note: `src/diffWebview.ts` already uses `\\s+`.)*
- **Fix:**
  1. Change `/\s+/g` to `/\\s+/g` in `src/webview.ts` (`computeFindHits`).
  2. Audit all other regexes in `src/webview.ts` inside the template literal to ensure every backslash is properly escaped.
  3. Add a unit/smoke check verifying that `getWebviewContent(...)` emits `q.replace(/\s+/g, '')` in the generated HTML.

### 1.0b Hex search ignores `Group` (`2`/`4`/`8`) and `Endian` (`LE`) display order (In Progress — P0)
- **Where:** `src/webview.ts` (`computeFindHits`, lines 968–987)
- **Root Cause:** When `Group` is set to `2`, `4`, or `8` and `Endian` is `LE`, HexMap displays multi-byte words in little-endian order (for example, raw memory bytes `e5 3e 01 00` at `0x00004004` are displayed as `00013ee5`). However, `computeFindHits` always searches `SEG_CHUNKS` in raw memory byte order (`00 01 3e e5`) and ignores `groupSize` and `endian`. Searching for the visible word `00013ee5` returns `0/0`.
- **Fix:**
  1. When `findMode === 'hex'` and `groupSize > 1 && endian === 'le'`:
     - If the user enters a grouped word (or `pat.length % groupSize === 0` without byte-level spaces), also/primarily search using **each `groupSize`-byte chunk reversed** (so `00013ee5` searches memory for `e5 3e 01 00` and matches `0x00004004`).
     - If the user enters space-separated 2-digit bytes (e.g., `e5 3e 01 00`), search raw memory byte order directly so both raw-byte and displayed-word workflows work seamlessly.
  2. Ensure `Filter` (`rowOverlapsHit`) and `findHits` highlighting work identically for `Group > 1` + `Endian = LE` matches.

### 1.0c Right-click Copy & `Ctrl+C` do not copy selected hex bytes (In Progress — P0)
- **Where:** `src/webview.ts` (selection & inspector copy logic, lines 407–411, 909–933, 1094–1112)
- **Root Cause:** Selecting bytes via click / Shift+click only updates the virtual selection range (`selStart`..`selEnd`) and shows **Copy Hex / Copy C / Copy Py** buttons in the bottom Inspector bar. There is no `copy` event listener, no `Ctrl+C`/`Cmd+C` handler, and no custom right-click `contextmenu` in `webview.ts`. As a result, right-clicking selected hex data and choosing **Copy** falls back to VS Code's host/tab context behavior (copying the file name/path instead of the selected bytes).
- **Fix:**
  1. Add `document.addEventListener('copy', ...)` and a `Ctrl+C`/`Cmd+C` `keydown` handler (when focus is not inside `<input>`): if there is no native text selection and `selStart !== null && selEnd !== null`, copy the selected hex bytes via `copyText(...)` and `e.clipboardData`.
  2. Add a custom right-click `contextmenu` on `#scroller` offering **Copy Hex**, **Copy C Array**, **Copy Python Bytes**, **Copy Address**, and **Export Selection (.bin)** (and suppress the default browser/host menu on hex byte cells when bytes are selected).

### 1.1 Misleading warning banner on `.bin` files
- **Where:** `src/parsers.ts` (`parseImage`, line 333)
- **What happens:** Every raw binary file falls through to the fallback and attaches the warning:
  > `"File is not a recognizable Intel HEX or S-record; showing raw bytes at base 0."`
- **Impact:** Opening any intentional `.bin` firmware image triggers a warning banner in the UI.
- **Fix:** Suppress this warning when the file extension is `.bin` (or when `looksText` is `false` on a `.bin` file), and only show it if a text-like file with a `.hex`/`.srec`/`.mot`/`.titxt` extension failed to parse.

### 1.2 TI-TXT parser silently discards valid blocks on a single bad token
- **Where:** `src/parsers.ts` (`parseTiTxt`, lines 265–267)
- **What happens:** If any token in a TI-TXT file is not a 2-digit hex byte (for example, an inline comment or trailing character), `parseTiTxt` immediately `return []`, discarding all previously parsed `@ADDR` blocks without pushing a warning.
- **Fix:** Push a line warning and either skip the bad token/line or fall back cleanly with a clear diagnostic.

### 1.3 S-Record `S5` / `S6` record count records are ignored
- **Where:** `src/parsers.ts` (`parseSRecord`, line 170)
- **What happens:** `S5` (16-bit data record count) and `S6` (24-bit data record count) are skipped without verifying that the count matches the number of `S1`/`S2`/`S3` records read.
- **Fix:** Count data records and emit a warning if an `S5`/`S6` record count mismatches.

### 1.4 Linear chunk lookup in Compare view (`getByte`)
- **Where:** `src/diffWebview.ts` (`getByte`, lines 199–204)
- **What happens:** `getByte(chunks, addr)` loops linearly through all segments for every byte of every row during `buildDiffModel()`. For images with many non-contiguous segments, this is `O(rows * rowBytes * segments)`.
- **Fix:** Use binary search on `chunks` (which are already sorted and non-overlapping from `buildSegments()`).

### 1.5 Full-image base64 + row-model materialization for large `.bin` files
- **Where:** `src/webview.ts` (`buildWebviewPayload`, `rebuildModel`) and `src/diffWebview.ts` (`buildDiffModel`)
- **What happens:** The entire image is base64-encoded into inline JSON inside the HTML, and `ALL` creates one JS object per 16-byte row in memory. This is very fast for typical MCU firmware (KB to a few MB), but for large binaries (20–100+ MB) memory usage grows significantly.
- **Fix (future):** Compute row slices on demand from `SEG_CHUNKS` instead of storing per-row `a`/`h`/`s`/`b` strings/arrays in `ALL`.

### 1.6 Compare tab does not auto-reload on file rebuild
- **Where:** `src/extension.ts` (`openHexDiffPanel`)
- **What happens:** Single-file `HexViewProvider` tabs watch disk changes and live-reload when firmware is rebuilt, whereas `<fileA> <-> <fileB>` diff tabs are static snapshots.
- **Fix:** Attach `FileSystemWatcher` listeners for both `leftUri` and `rightUri` in `openHexDiffPanel` and post an update message to re-diff on rebuild.

### 1.7 No automated unit tests
- **Where:** `package.json` (`scripts`)
- **What happens:** Currently only `tsc -p ./` and `vm.Script` syntax checks are run; there is no `npm test` suite covering Intel HEX (`00`/`01`/`02`/`03`/`04`/`05`), S-Record (`S1`/`S2`/`S3`/`S5`/`S7`/`S8`/`S9`), TI-TXT, overlapping segment merging, or CRC32/SHA256.
- **Fix:** Add a lightweight Node test script (`node --test`) covering `parseImage()` across all formats and edge cases.

---

## 2. Recommended New Features

### High-Value Embedded Firmware Features

1. **Base Address Offset inside the Compare Tab (`.hex` vs `.bin`)**
   - **Problem:** Comparing `firmware.hex` (linked at `0x08000000`) with `firmware.bin` (default base `0x00000000`) currently aligns by raw address and shows 100% mismatch.
   - **Feature:** Add **Left Base** and **Right Base** address inputs in `diffWebview.ts` (pre-filled or editable, e.g., `0x08000000`) so a `.bin` can be aligned directly against a `.hex`/`.srec`.

2. **Compare View: Group Size (`1/2/4/8`), Endianness (`LE/BE`), and Diff Export**
   - Bring the main viewer's **Group** and **Endian** controls into `diffWebview.ts` so 16-bit/32-bit word differences are easy to read.
   - Add an **Export Diff** button to save a summary of changed address ranges (Markdown, CSV, or JSON) or export changed bytes.

3. **ARM Cortex-M Vector Table & Reset Handler Decoder**
   - When an image starts at a typical flash base (or at `0x00000000` / `0x08000000`), optionally decode the first words in the **Info** panel or **Inspector**:
     - Word 0: Initial Stack Pointer (`MSP`)
     - Word 1: Reset Handler address (+ Thumb bit check)
     - Words 2–15: Core exception vectors (`NMI`, `HardFault`, `SysTick`, etc.)

4. **Checksum / CRC Verification & Patch Calculator**
   - In the **Info** panel (or Inspector selection), add common embedded CRC algorithms (`CRC-16/CCITT`, `CRC-16/MODBUS`, `CRC-32`, `CRC-32/MPEG-2`, `8-bit sum`) over the **selected byte range** or full image.

5. **Bookmarks / Address Notes & Jump History**
   - Let users bookmark interesting addresses with a short label (persisted per workspace/file via `vscode.setState` or `workspaceState`) and navigate **Back / Forward** (`Alt+Left` / `Alt+Right`) across jumps from `Goto`, `Find`, `Strings`, and the Memory Map bar.

6. **ELF / MAP Symbol Overlay (Integration with `map_syntax_ext` / `elf_viewer_ext`)**
   - Allow loading a companion `.map` or `.elf` symbol table (or auto-detecting a matching `.map` file next to `.hex`/`.bin`) to display function/variable names inline or in the **Goto** dropdown and **Inspector**.

7. **Hex Copy Formats in Inspector**
   - In addition to copying raw hex or address, add quick-copy buttons for **C array** (`{ 0x00, 0xC5, ... }`), **Python bytes** (`b"\x00\xc5..."`), and **Space-separated hex**.

8. **Command: Open Active File in HexMap**
   - Add an editor title-bar button / Command Palette command (`HexMap: Open in Hex Viewer`) so users can open any file (including `.hex` opened as text) in HexMap with one click.

---

## 3. Suggested Priority Order

| Priority | Item | Effort | Impact |
| :--- | :--- | :--- | :--- |
| **P0** | Fix `\\s+` escape bug in `webview.ts` Hex Find (`01 99 ff` with spaces) | Small | Fixes broken space-separated hex search |
| **P0** | Respect `Group` (`2`/`4`/`8`) & `Endian` (`LE`) in Hex Find (`00013ee5`) | Small | Matches what the user sees on screen |
| **P0** | Add right-click context menu & `Ctrl+C` / `copy` handler for selected hex bytes | Small | Standard Copy UX in hex view |
| **P0** | Suppress `.bin` fallback warning + fix `parseTiTxt` error handling | Small | Clean UX on every `.bin` |
| **P0** | Add **Left/Right Base Address** in Compare tab (`.hex` vs `.bin`) | Small | Unlocks `.hex` ↔ `.bin` diff |
| **P1** | Add `npm test` unit tests for `parsers.ts` | Small | Prevents regressions |
| **P1** | Binary-search `getByte()` + auto-reload in Compare tab | Small | Faster & live-reloading diffs |
| **P2** | Selection CRC-16 / CRC-32 + Copy as C array / Python bytes | Medium | Daily embedded utility |
| **P2** | Jump Back/Forward history + Bookmarks | Medium | Much smoother navigation |
| **P3** | ARM Cortex-M Vector Table preview + `.map` symbol overlay | Medium–Large | Deep embedded integration |
