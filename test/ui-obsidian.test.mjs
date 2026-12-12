import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const SHA = '36313f85a6c105b7c02c523fa6d216fd4d409d7a';

test('every copied ObsidianUI file names its source and is listed with the MIT notice', () => {
  const notices = read('THIRD_PARTY_NOTICES.md');
  assert.ok(notices.includes(SHA));
  assert.ok(notices.includes('MIT License'));
  assert.ok(notices.includes('Copyright (c) 2026 ObsidianUI'));
  assert.ok(notices.includes('The above copyright notice and this permission notice shall be included in all'));
  const files = readdirSync(new URL('app/_components/ui/', root));
  assert.ok(files.length > 0);
  for (const file of files) {
    const head = read(`app/_components/ui/${file}`).split('\n').slice(0, 3).join('\n');
    assert.match(head, /From ObsidianUI \(MIT, see THIRD_PARTY_NOTICES\.md\), src\/\S+ at 36313f85a6c1;/, file);
    assert.ok(notices.includes(`\`app/_components/ui/${file}\``), `${file} is listed in THIRD_PARTY_NOTICES.md`);
  }
});

test("none of ObsidianUI's agent instruction files or skills were copied", () => {
  for (const path of ['AGENTS.md', 'MCP.md', 'AGENT_ACCESS.md', 'skills', 'app/_components/ui/AGENTS.md', 'app/_components/ui/skills']) {
    assert.equal(existsSync(new URL(path, root)), false, path);
  }
});

// WCAG contrast from the theme tokens, oklch converted to sRGB (Bjorn Ottosson's OKLab matrices).
function luminance(value) {
  let rgb;
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    rgb = [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16) / 255)
      .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  } else {
    const [L, C, h = 0] = /^oklch\(([^)]+)\)$/.exec(value)[1].trim().split(/\s+/).map(Number);
    const a = C * Math.cos(h * Math.PI / 180);
    const b = C * Math.sin(h * Math.PI / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
    ].map(c => Math.min(1, Math.max(0, c)));
  }
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
const contrast = (x, y) => {
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
};

test('text colours reach 4.5:1 on their backgrounds in the one light stone theme, on white, on stone and on the tints', () => {
  const css = read('app/globals.css');
  assert.doesNotMatch(css, /^\.dark\s*\{/m, 'one light theme');
  const tokens = Object.fromEntries([.../:root\s*\{([^}]*)\}/.exec(css)[1].matchAll(/--([\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
  const pairs = [
    ['foreground', 'background'], ['foreground', 'card'],
    ['muted-foreground', 'background'], ['muted-foreground', 'card'],
    ['primary-foreground', 'primary'],
    ['destructive', 'card'], ['signal', 'card'], ['signal', 'background'],
    // Cobalt, brick and emerald text on white, on warm stone and on their own tints (pills, the short and spare
    // figures), slate on white, on stone and on the panels, white on the obsidian sheet, ink on stone.
    ['sky-ink', 'paper-hi'], ['sky-ink', 'sky-tint'], ['sky-ink', 'paper-band'], ['coral-ink', 'paper-hi'], ['coral-ink', 'coral-tint'],
    ['coral-ink', 'stone'], ['green-ink', 'paper-hi'], ['green-ink', 'green-tint'], ['green-ink', 'stone'], ['paper-hi', 'dark'],
    ['ink-0', 'stone'], ['ink-dim', 'paper'], ['ink-dim', 'paper-hi'], ['ink-dim', 'paper-band'], ['ink-dim', 'panel'], ['ink-dim', 'stone'],
  ];
  for (const [text, bg] of pairs) {
    const ratio = contrast(tokens[text], tokens[bg]);
    if (process.env.SHOW_CONTRAST) console.log(`--${text} on --${bg} ${ratio.toFixed(2)}:1`);
    assert.ok(ratio >= 4.5, `--${text} on --${bg} is ${ratio.toFixed(2)}:1`);
  }
});

test('the quiet chart dates use the slate text colour, which reads at 4.5:1 or more on white and on the stone proof panel', () => {
  const css = read('app/globals.css');
  const tokens = Object.fromEntries([.../:root\s*\{([^}]*)\}/.exec(css)[1].matchAll(/--([\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
  const rule = /\.drawdown\.is-quiet \.drawdown-axis\s*\{([^}]*)\}/.exec(css)?.[1] || '';
  assert.match(rule, /color:\s*var\(--ink-dim\)/);
  // The old grey: 3.33:1 on white and 3.02:1 on stone, below the 4.5:1 that 10-11px text needs.
  assert.ok(contrast('#8a8d93', tokens.stone) < 4.5);
  for (const bg of ['paper-hi', 'stone']) assert.ok(contrast(tokens['ink-dim'], tokens[bg]) >= 4.5, `--ink-dim on --${bg}`);
  assert.ok(Math.abs(contrast(tokens['ink-dim'], tokens.stone) - 4.64) < 0.01);
});

test('in the phone menu the open wallet picker stacks under its button and may shrink to the menu width', () => {
  const css = read('app/globals.css');
  const block = selector => new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] || '';
  const wrap = block('.wallet-wrap-menu');
  assert.match(wrap, /width:\s*100%/);
  assert.match(wrap, /min-width:\s*0/);
  assert.match(wrap, /flex-direction:\s*column/);
  assert.match(wrap, /align-items:\s*stretch/);
  const pop = block('.wallet-wrap-menu .wallet-pop');
  assert.match(pop, /position:\s*static/);
  assert.match(pop, /width:\s*100%/);
  // The floating popover keeps its 240px minimum elsewhere; inside the menu it must not.
  assert.match(pop, /min-width:\s*0/);
  assert.match(block('.wallet-pop'), /min-width:\s*240px/);
  assert.match(block('.wallet-wrap-menu .wallet-btn-menu'), /min-width:\s*0/);
});
