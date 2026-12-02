const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function stripInterpolations(code) {
  let out = '';
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '$' && code[i + 1] === '{') {
      let depth = 1, j = i + 2;
      while (j < code.length && depth > 0) {
        if (code[j] === '{') depth++;
        else if (code[j] === '}') depth--;
        j++;
      }
      out += '0';
      i = j - 1;
    } else out += code[i];
  }
  return out;
}

test('webview <script> blocks are syntactically valid JS', () => {
  const srcDir = path.join(__dirname, '..', 'src');
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.ts'));
  assert.ok(files.length > 0, 'expected src/*.ts files');
  let checked = 0;
  for (const f of files) {
    const text = fs.readFileSync(path.join(srcDir, f), 'utf8');
    const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
    let m;
    while ((m = re.exec(text))) {
      checked++;
      assert.doesNotThrow(() => new vm.Script(stripInterpolations(m[1]), { filename: f }), `${f} script block must parse`);
    }
  }
  assert.ok(checked > 0, 'expected at least one <script> block');
});
