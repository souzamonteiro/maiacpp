#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const COMP_DIR = path.join(ROOT_DIR, 'compiler');
const OUT_DIR = path.join(ROOT_DIR, 'out');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const MAIAJS_DIR = path.resolve(ROOT_DIR, '..', 'maiajs');

if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });
if (!fs.existsSync(DIST_DIR)) fs.mkdirSync(DIST_DIR, { recursive: true });

function removeTryKeywordBlocks(src) {
  var prev = '';
  var cur = src;
  while (cur !== prev) {
    prev = cur;
    cur = cur.replace(/\btry\s*\{/g, '{');
    var out = '';
    var i = 0;
    var inS = false, inD = false, inT = false, tplBrace = 0, inLC = false, inBC = false, inRx = false, inRxCls = false;
    var lastSig = '';
    while (i < cur.length) {
      var ch = cur[i];
      var nx = cur[i + 1];
      if (inLC) { out += ch; if (ch === '\n') inLC = false; i++; continue; }
      if (inBC) { out += ch; if (ch === '*' && nx === '/') { out += '/'; i += 2; inBC = false; continue; } i++; continue; }
      if (inRx) {
        out += ch;
        if (ch === '\\' && nx !== undefined) { out += nx; i += 2; continue; }
        if (ch === '[') inRxCls = true;
        else if (ch === ']') inRxCls = false;
        else if (ch === '/' && !inRxCls) { inRx = false; lastSig = ')'; }
        i++; continue;
      }
      if (inS) { out += ch; if (ch === '\\' && nx !== undefined) { out += nx; i += 2; continue; } if (ch === "'") { inS = false; lastSig = "'"; } i++; continue; }
      if (inD) { out += ch; if (ch === '\\' && nx !== undefined) { out += nx; i += 2; continue; } if (ch === '"') { inD = false; lastSig = '"'; } i++; continue; }
      if (inT) {
        out += ch;
        if (ch === '\\' && nx !== undefined) { out += nx; i += 2; continue; }
        if (ch === '$' && nx === '{') { out += '{'; i += 2; tplBrace++; lastSig = '{'; continue; }
        if (ch === '}' && tplBrace > 0) { tplBrace--; lastSig = '}'; i++; continue; }
        if (ch === '`' && tplBrace === 0) { inT = false; lastSig = '`'; }
        i++; continue;
      }
      if (ch === '/' && nx === '/') { out += '//'; i += 2; inLC = true; continue; }
      if (ch === '/' && nx === '*') { out += '/*'; i += 2; inBC = true; continue; }
      if (ch === '/' && '=(,[!:&|?;{}\n'.includes(lastSig)) { out += '/'; i++; inRx = true; inRxCls = false; continue; }
      if (ch === "'") { out += ch; i++; inS = true; continue; }
      if (ch === '"') { out += ch; i++; inD = true; continue; }
      if (ch === '`') { out += ch; i++; inT = true; continue; }

      if ((ch === 'c' || ch === 'f') && (i === 0 || !/[A-Za-z0-9_$]/.test(cur[i - 1]))) {
        var m = /^(catch\s*\([^)]*\)\s*\{|finally\s*\{)/.exec(cur.slice(i));
        if (m) {
          var j = i + m[0].length;
          var depth = 1;
          var sS = false, sD = false, sT = false, sLC = false, sBC = false, sRx = false, sRxC = false, sSig = '';
          while (j < cur.length && depth > 0) {
            var c2 = cur[j], n2 = cur[j + 1];
            if (sLC) { if (c2 === '\n') sLC = false; j++; continue; }
            if (sBC) { if (c2 === '*' && n2 === '/') { j += 2; sBC = false; continue; } j++; continue; }
            if (sRx) { if (c2 === '\\' && n2 !== undefined) { j += 2; continue; } if (c2 === '[') sRxC = true; else if (c2 === ']') sRxC = false; else if (c2 === '/' && !sRxC) { sRx = false; sSig = ')'; } j++; continue; }
            if (sS) { if (c2 === '\\' && n2 !== undefined) { j += 2; continue; } if (c2 === "'") { sS = false; sSig = "'"; } j++; continue; }
            if (sD) { if (c2 === '\\' && n2 !== undefined) { j += 2; continue; } if (c2 === '"') { sD = false; sSig = '"'; } j++; continue; }
            if (sT) { if (c2 === '\\' && n2 !== undefined) { j += 2; continue; } if (c2 === '`') { sT = false; sSig = '`'; } j++; continue; }
            if (c2 === '/' && n2 === '/') { sLC = true; j += 2; continue; }
            if (c2 === '/' && n2 === '*') { sBC = true; j += 2; continue; }
            if (c2 === '/' && '=(,[!:&|?;{}\n'.includes(sSig)) { sRx = true; sRxC = false; j++; continue; }
            if (c2 === "'") { sS = true; j++; continue; }
            if (c2 === '"') { sD = true; j++; continue; }
            if (c2 === '`') { sT = true; j++; continue; }
            if (c2 === '{') depth++;
            else if (c2 === '}') depth--;
            if (c2 !== ' ' && c2 !== '\t' && c2 !== '\r') sSig = c2;
            j++;
          }
          i = j;
          continue;
        }
      }

      if (ch !== ' ' && ch !== '\t' && ch !== '\r') lastSig = ch;
      out += ch;
      i++;
    }
    cur = out;
  }
  return cur;
}

function stripModuleWrapper(src) {
  let out = src;
  out = out.replace(/^#!.*\r?\n/, '');
  out = out.replace(/^\s*['"]use strict['"];?\r?\n?/m, '');
  out = out.replace(/^(?:const|let|var)\s+[^=\n]+\s*=\s*require\([^)]+\);\r?\n?/gm, '');
  // Strip `if (require.main === module) { ... }` at end of cpp-compiler.js
  out = out.replace(/if\s*\(\s*require\.main\s*===\s*module\s*\)\s*\{[\s\S]*?\n\}\s*(?=\n*module\.exports)/m, '');
  out = out.replace(/module\.exports\s*=\s*[\s\S]*$/, '');
  out = removeTryKeywordBlocks(out);
  return out;
}

function buildBundleJs(outPath) {
  const ptcSrc = stripModuleWrapper(fs.readFileSync(path.join(COMP_DIR, 'parse-tree-collector.js'), 'utf8'));
  const ppSrc = stripModuleWrapper(fs.readFileSync(path.join(COMP_DIR, 'cpp-preprocessor.js'), 'utf8'));
  const parserSrc = stripModuleWrapper(fs.readFileSync(path.join(COMP_DIR, 'cpp-parser.js'), 'utf8'));
  const ccSrc = stripModuleWrapper(fs.readFileSync(path.join(COMP_DIR, 'cpp-compiler.js'), 'utf8'));

  const helpers = [
    "var __wasmInput = { source: '' };",
    "function maiacppReadFileSync(p, enc) { return __wasmInput.source; }",
    "var __dirname = '.';",
    "var __filename = 'input.cpp';",
    "var fs = { readFileSync: function(p, enc) { return __wasmInput.source; }, writeFileSync: function(p, data, enc) {}, unlinkSync: function(p) {}, existsSync: function(p) { return 0; }, statSync: function(p) { return { isFile: function() { return 0; } }; } };",
    "var path = { dirname: function(p) { return '.'; }, resolve: function(a, b) { return b || a || '.'; }, join: function(a, b) { return a + '/' + b; }, basename: function(p) { return p || ''; } };",
    "var process = { env: {}, argv: [], pid: 1, execPath: 'node' };",
    "function spawnSync(cmd, args, opts) { return { status: 1, stdout: '', stderr: '' }; }",
    "function maiacppError(msg) { return { message: String(msg || 'Error') }; }",
    "function maiacppParseInt(s, radix) {",
    "  var str = String(s || '').trim();",
    "  if (!str) return 0;",
    "  var neg = false;",
    "  var i = 0;",
    "  var ch0 = str.charCodeAt(0);",
    "  if (ch0 === 45) { neg = true; i = 1; }",
    "  else if (ch0 === 43) { i = 1; }",
    "  var base = radix | 0;",
    "  if (base === 0) base = 10;",
    "  if (base === 16 && i + 1 < str.length && str.charCodeAt(i) === 48 && (str.charCodeAt(i + 1) === 120 || str.charCodeAt(i + 1) === 88)) i += 2;",
    "  var acc = 0;",
    "  while (i < str.length) {",
    "    var c = str.charCodeAt(i);",
    "    var d = -1;",
    "    if (c >= 48 && c <= 57) d = c - 48;",
    "    else if (c >= 65 && c <= 90) d = c - 55;",
    "    else if (c >= 97 && c <= 122) d = c - 87;",
    "    if (d < 0 || d >= base) break;",
    "    acc = acc * base + d;",
    "    i++;",
    "  }",
    "  return (neg ? -1 : 1) * acc;",
    "}",
    "function maiacppIsFinite(x) { return (x === x && (x - x) === 0) ? 1 : 0; }",
    "function maiacppParseFloat(s) {",
    "  var str = String(s || '').trim();",
    "  if (!str) return 0;",
    "  var neg = false;",
    "  var i = 0;",
    "  if (str.charCodeAt(0) === 45) { neg = true; i = 1; } else if (str.charCodeAt(0) === 43) { i = 1; }",
    "  var val = 0;",
    "  while (i < str.length) { var c = str.charCodeAt(i); if (c < 48 || c > 57) break; val = val * 10 + (c - 48); i++; }",
    "  if (i < str.length && str.charCodeAt(i) === 46) { i++; var frac = 0.1; while (i < str.length) { var c2 = str.charCodeAt(i); if (c2 < 48 || c2 > 57) break; val += (c2 - 48) * frac; frac *= 0.1; i++; } }",
    "  return (neg ? -1 : 1) * val;",
    "}",
    "function maiacppFloor(x) { var i = x | 0; return (x < 0 && x !== i) ? (i - 1) : i; }",
    "function maiacppMathMax(a, b) { return a > b ? a : b; }",
    "function maiacppMathMin(a, b) { return a < b ? a : b; }",
    "function maiacppImul(a, b) { return ((a | 0) * (b | 0)) | 0; }",
    "function maiacppRepeat(s, n) { var out = ''; var cnt = n | 0; if (cnt < 0) cnt = 0; if (cnt > 1000) cnt = 1000; var i = 0; while (i < cnt) { out += s; i++; } return out; }",
    "function maiacppArrayFrom(iter) {",
    "  var out = [];",
    "  if (!iter) return out;",
    "  if (Array.isArray(iter)) return iter.slice();",
    "  for (const v of iter) { out.push(v); }",
    "  return out;",
    "}"
  ].join('\n');

  let bundle = [
    helpers,
    ptcSrc,
    ppSrc,
    parserSrc,
    ccSrc,
    '\nfunction compileCppToC(source) {\n  __wasmInput.source = String(source);\n  var compiler = new Cpp98Compiler("input.cpp", {\n    source: __wasmInput.source,\n    parseProbeTimeoutMs: 0,\n    parseProbeMaxSourceLength: 0,\n    astStrict: false,\n    allowDeterministicFunctionFolding: true,\n    emitLoweringDiagnostics: false\n  });\n  return compiler.compile();\n}\n'
  ].join('\n');

  bundle = bundle
    .replace(/return rx\.exec\(sub\);/g, 'return sub.match(rx);')
    .replace(/\.filter\(Boolean\)/g, '.filter((x) => !!x)')
    .replace(/\.codePointAt\(/g, '.charCodeAt(')
    .replace(/\.substring\(/g, '.slice(')
    .replace(/\bfs\.readFileSync\(/g, 'maiacppReadFileSync(')
    .replace(/\bBoolean\(/g, '!!(')
    .replace(/\bnew\s+Error\(/g, 'maiacppError(')
    .replace(/\bNumber\.parseInt\(/g, 'maiacppParseInt(')
    .replace(/\bparseInt\(/g, 'maiacppParseInt(')
    .replace(/\bNumber\.parseFloat\(/g, 'maiacppParseFloat(')
    .replace(/\bparseFloat\(/g, 'maiacppParseFloat(')
    .replace(/\bNumber\.isFinite\(/g, 'maiacppIsFinite(')
    .replace(/\bMath\.floor\(/g, 'maiacppFloor(')
    .replace(/\bMath\.max\(/g, 'maiacppMathMax(')
    .replace(/\bMath\.min\(/g, 'maiacppMathMin(')
    .replace(/\bMath\.imul\(/g, 'maiacppImul(')
    .replace(/\bNumber\.POSITIVE_INFINITY\b/g, '1e308')
    .replace(/\bos\.tmpdir\(\)/g, "'/tmp'")
    .replace(/\bArray\.from\(/g, 'maiacppArrayFrom(')
    .replace(/'  '\.repeat\(/g, "maiacppRepeat('  ', ")
    .replace(/' '\.repeat\(/g, "maiacppRepeat(' ', ")
    .replace(/'\*'\.repeat\(/g, "maiacppRepeat('*', ")
    .replace(/'&'\.repeat\(/g, "maiacppRepeat('&', ")
    .replace(/'_ptr'\.repeat\(/g, "maiacppRepeat('_ptr', ")
    .replace(/\bDate\.now\(\)/g, '0')
    .replace(/\$\$\{/g, '${"$"}${');

  fs.writeFileSync(outPath, bundle, 'utf8');
}

const bundleJs = path.join(OUT_DIR, 'maiacpp_bundle.js');
const bundleCpp = path.join(OUT_DIR, 'maiacpp_bundle.cpp');
const bundleC = path.join(OUT_DIR, 'maiacpp_bundle.c');
const bundleWat = path.join(OUT_DIR, 'maiacpp_bundle.wat');
const bundleWasm = path.join(DIST_DIR, 'maiacpp_bundle.wasm');

console.log('[1/6] Building bundle JS...');
buildBundleJs(bundleJs);

console.log('[2/6] Transpiling JS -> C++...');
execFileSync(
  process.execPath,
  ['--stack-size=4096', '--max-old-space-size=8192', path.join(MAIAJS_DIR, 'compiler/ecmascript-compiler.js'), '--file', bundleJs, '--cpp-out', bundleCpp],
  { cwd: MAIAJS_DIR, stdio: 'inherit' }
);

console.log('[3/6] Transpiling C++ -> C...');
const cppStdout = execFileSync(
  process.execPath,
  [path.join(COMP_DIR, 'cpp-compiler.js'), bundleCpp],
  { cwd: MAIAJS_DIR, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
);
if (cppStdout.split(/\r?\n/).slice(0, 5).some(l => l.includes('Parser falhou'))) {
  const errLine = cppStdout.split(/\r?\n/).slice(0, 10).find(l => l.includes('at line ') || l.includes('Parser falhou')) || 'C++ parse failed';
  throw new Error('cpp-compiler failed: ' + errLine);
}
let cCode = cppStdout.split(/\r?\n/).slice(2).join('\n');
cCode = cCode.replace(/\\u000073/g, ';').replace(/\\\\073/g, ';').replace(/\\073/g, ';').replace(/\\173/g, '{').replace(/\\175/g, '}');
cCode = cCode.replace(/^\s*extern\s+void\s+free\s*\(\s*void\s*\*\s*\)\s*;\s*$/gm, '');
cCode = cCode.replace(/\bdynamic_cast<(?:Set|Map)\*>/g, '');
cCode = cCode
  .replace(/\bdelete (Stmt|ArrayStmt|Expression)\b/g, 'delete$1')
  .replace(/"delete (d|Expression|array)/g, '"delete$1')
  .replace(/\bconst void\* selfRef = this;/g, 'const void* selfRef = self;')
  .replace(/SymbolTable_ctor_init__pvi\(([^,]+),\s*this\)/g, 'SymbolTable_ctor_init__pvi($1, self)')
  .replace(/([A-Za-z0-9_>-]+)\s*=\s*\(CEmitter\*\)__malloc\(\(unsigned long\)sizeof\(CEmitter\)\);/g, '$1 = (CEmitter*)__malloc((unsigned long)sizeof(CEmitter)); CEmitter_ctor_init__pv($1);')
  .replace(/([A-Za-z0-9_>-]+)\s*=\s*\(SymbolTable\*\)__malloc\(\(unsigned long\)sizeof\(SymbolTable\)\);(?!\s*(?:\(void\))?SymbolTable_ctor_init)/g, '$1 = (SymbolTable*)__malloc((unsigned long)sizeof(SymbolTable)); SymbolTable_ctor_init__pvi($1, 0);')
  .replace(/^\s*extern\s+int\s+__[A-Za-z_][A-Za-z0-9_]*__split\([^;]*;\s*$/gm, '')
  .replace(/\b__([A-Za-z_][A-Za-z0-9_]*)__split\(("[^"]*")\)/g, '__maia_js_split((void*)($1), (long)($2))');
fs.writeFileSync(bundleC, cCode, 'utf8');

console.log('[4/6] Patching WASM runtime...');
execFileSync(
  process.execPath,
  [path.join(MAIAJS_DIR, 'tools/wasm/patch_bundle_c_runtime.js'), bundleC],
  { cwd: MAIAJS_DIR, stdio: 'inherit' }
);

console.log('[5/6] Compiling C -> WAT...');
const cToWatScript = `
const fs = require('fs');
const { compileSource } = require(${JSON.stringify(path.resolve(ROOT_DIR, '..', 'maiac', 'compiler', 'c-compiler.js'))});
const src = fs.readFileSync(${JSON.stringify(bundleC)}, 'utf8');
const r = compileSource(src, { validate: false, serializeParseTrees: false });
fs.writeFileSync(${JSON.stringify(bundleWat)}, r.wat, 'utf8');
`;
execFileSync(process.execPath, ['--max-old-space-size=8192', '-e', cToWatScript], { stdio: 'inherit' });

console.log('[6/6] Assembling WAT -> WASM...');
const watToWasmScript = `
const fs = require('fs');
const WatAssembler = require(${JSON.stringify(path.resolve(ROOT_DIR, '..', 'maiawasm', 'assembler', 'wat-assembler.js'))});
const wat = fs.readFileSync(${JSON.stringify(bundleWat)}, 'utf8');
const wasm = new WatAssembler().assemble(wat);
new WebAssembly.Module(wasm);
fs.writeFileSync(${JSON.stringify(bundleWasm)}, wasm);
fs.unlinkSync(${JSON.stringify(bundleWat)});
console.log('[build-wasm] Generated ' + ${JSON.stringify(bundleWasm)} + ' (' + wasm.length + ' bytes)');
`;
execFileSync(process.execPath, ['--max-old-space-size=4096', '-e', watToWasmScript], { stdio: 'inherit' });
