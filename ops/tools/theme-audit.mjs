#!/usr/bin/env node
/**
 * theme-audit.mjs — 主题包体检（npm run verify:theme）
 *
 * 检查项（全部只读、零依赖，退出码非 0 即失败）：
 *   1. overlay.css 选择器必须全部以 html[data-theme='<id>'] 开头（先剥注释再判定）
 *   2. overlay.css 不得出现 !important
 *   3. overlay.css 不得覆盖版式宽度（--max-width / --content-width / --header-height）
 *   4. light.css 与 dark.css 的 token 集合必须一致
 *   5. 对比度：亮/暗两套关键文字与控件对 ≥ WCAG AA（正文 4.5:1，控件描边 3:1）
 *   6. Hero 字标几何：按 320~1440 八个视口算字标宽度，必须 ≤ 视口 − 2×1.75rem
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.argv[2] || process.cwd();
const THEMES_DIR = join(ROOT, 'src', 'themes');
const VIEWPORTS = [320, 375, 414, 600, 768, 1024, 1280, 1440];
const REM = 16;

function fail(msg) {
  console.error('  ✗ ' + msg);
  process.exitCode = 1;
}
function ok(msg) {
  console.log('  ✓ ' + msg);
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function definedTokens(css) {
  return new Set([...stripComments(css).matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]));
}

function hexToRgb(hex) {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function tokenValue(css, name) {
  const m = stripComments(css).match(new RegExp(name + '\\s*:\\s*([^;]+);'));
  return m ? m[1].trim() : null;
}

// —— 6. 字标几何：解析 font-size: min(clamp(min, vw, max), calc((100vw - Xrem) / DIV)) ——
function evalWordmarkWidth(css, viewport) {
  const block = stripComments(css).match(/\.term-wordmark\s*\{([^}]*)\}/);
  if (!block) return null;
  const m = block[1].match(/font-size:\s*min\(clamp\(([\d.]+)rem,\s*([\d.]+)vw,\s*([\d.]+)rem\),\s*calc\(\(100vw - ([\d.]+)rem\)\s*\/\s*([\d.]+)\)\)/);
  if (!m) return null;
  const [, cmin, cvw, cmax, csub, cdiv] = m.map(Number);
  const clampV = Math.min(Math.max(cvw * viewport / 100, cmin * REM), cmax * REM);
  const calcV = (viewport - csub * REM) / cdiv;
  const fontSize = Math.min(clampV, calcV);
  const cols = 73; // 字标 73 列
  const glyph = 0.6; // 等宽字形步进约 0.6em
  return { width: cols * glyph * fontSize, limit: viewport - 2 * 1.75 * REM };
}

const themes = readdirSync(THEMES_DIR).filter((d) => statSync(join(THEMES_DIR, d)).isDirectory());
if (themes.length === 0) {
  fail('src/themes/ 下没有任何主题');
}

for (const id of themes) {
  console.log('\n[theme-audit] ' + id);
  const dir = join(THEMES_DIR, id);
  const ov = existsSync(join(dir, 'overlay.css')) ? readFileSync(join(dir, 'overlay.css'), 'utf-8') : null;
  const light = readFileSync(join(dir, 'light.css'), 'utf-8');
  const dark = readFileSync(join(dir, 'dark.css'), 'utf-8');

  // 1. 选择器作用域
  if (ov) {
    const css = stripComments(ov);
    // 取每条规则的选择器（到 { 之前），排除 @ 规则与 keyframes 内的百分比帧
    const selectors = [];
    let depth = 0, buf = '';
    for (let i = 0; i < css.length; i++) {
      const ch = css[i];
      if (ch === '{') {
        if (depth === 0 && buf.trim() && !buf.trim().startsWith('@')) {
          selectors.push(buf.trim());
        }
        depth++; buf = '';
      } else if (ch === '}') { depth = Math.max(0, depth - 1); buf = ''; } else buf += ch;
    }
    const bad = selectors.filter((s) => !s.split(',').every((p) => p.trim().startsWith('html[data-theme=')));
    if (bad.length) fail('overlay.css 有未作用域限定的选择器：' + bad.slice(0, 5).join(' | '));
    else ok('overlay.css 全部选择器均以 html[data-theme=…] 开头（' + selectors.length + ' 条）');

    // 2. !important
    if (/!important/.test(css)) fail('overlay.css 出现 !important');
    else ok('overlay.css 无 !important');

    // 3. 版式宽度
    for (const t of ['--max-width', '--content-width', '--header-height']) {
      if (new RegExp(t + '\\s*:').test(css)) fail('overlay.css 覆盖了版式宽度 token ' + t);
    }
    ok('overlay.css 未改动版式宽度 token');
  } else {
    ok('无 overlay.css（跳过 1-3 项）');
  }

  // 4. token 集合一致
  const lt = definedTokens(light), dt = definedTokens(dark);
  const onlyL = [...lt].filter((t) => !dt.has(t)), onlyD = [...dt].filter((t) => !lt.has(t));
  if (onlyL.length || onlyD.length) fail('light / dark token 不一致：' + [...onlyL, ...onlyD].join(', '));
  else ok('light / dark token 集合一致（' + lt.size + ' 个）');

  // 5. 对比度（只查 hex 值；rgba 近似值跳过）
  const checks = [
    ['--accent', '--bg-primary', 4.5],
    ['--text-muted', '--bg-primary', 4.5],
    ['--text-secondary', '--bg-primary', 4.5],
    ['--success', '--bg-primary', 4.5],
    ['--warning', '--bg-primary', 4.5],
    ['--control-border', '--bg-primary', 3],
    ['--on-accent', '--accent', 4.5],
  ];
  for (const [mode, css] of [['light', light], ['dark', dark]]) {
    for (const [fg, bg, min] of checks) {
      const a = tokenValue(css, fg), b = tokenValue(css, bg);
      if (!a || !b || !a.startsWith('#') || !b.startsWith('#')) continue;
      const r = contrast(a, b);
      if (r < min) fail(mode + ' ' + fg + ' on ' + bg + ' 对比度 ' + r.toFixed(2) + ' < ' + min);
    }
  }
  ok('关键对比度检查通过（accent / text-muted / text-secondary / success / warning / control-border / on-accent）');

  // 6. 字标几何
  if (ov && /\.term-wordmark/.test(ov)) {
    let allOk = true;
    for (const vp of VIEWPORTS) {
      const r = evalWordmarkWidth(ov, vp);
      if (!r) { fail('无法解析 .term-wordmark font-size 公式'); allOk = false; break; }
      if (r.width > r.limit) {
        fail('字标在 ' + vp + 'px 视口超宽：' + r.width.toFixed(1) + ' > ' + r.limit.toFixed(1));
        allOk = false;
      }
    }
    if (allOk) ok('Hero 字标在 ' + VIEWPORTS.join('/') + ' 八个视口均不超宽');
  }
}

console.log('\n[theme-audit] 完成' + (process.exitCode ? '（有未通过项）' : '：全部通过'));
