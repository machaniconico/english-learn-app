import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { LEVEL_STYLES } from './levelStyles';
import { CEFR_ORDER } from '../hooks/useUserLevel';

// --- Tailwind の実際の色定義(oklch)から WCAG コントラスト比を計算する ---
const theme = readFileSync(resolve(process.cwd(), 'node_modules/tailwindcss/theme.css'), 'utf8');

type RGB = [number, number, number]; // linear sRGB

function color(name: string): RGB {
  if (name === 'white') return [1, 1, 1];
  const m = theme.match(new RegExp(`--color-${name}: oklch\\(([\\d.]+)% ([\\d.]+) ([\\d.]+)\\)`));
  if (!m) throw new Error(`unknown color: ${name}`);
  const L = Number(m[1]) / 100;
  const h = (Number(m[3]) * Math.PI) / 180;
  const a = Number(m[2]) * Math.cos(h);
  const b = Number(m[2]) * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return [
    clamp(4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s),
    clamp(-1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s),
    clamp(-0.0041960863 * l - 0.7034186147 * mm + 1.7076147010 * s),
  ];
}

const gamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

// アルファ合成はブラウザと同じく sRGB 空間で行う。
function blend(fg: RGB, bg: RGB, alpha: number): RGB {
  return fg.map((c, i) => linear(gamma(c) * alpha + gamma(bg[i]) * (1 - alpha))) as RGB;
}

function contrast(x: RGB, y: RGB): number {
  const lum = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

function pick(classes: string, re: RegExp): RegExpMatchArray {
  const m = classes.match(re);
  if (!m) throw new Error(`${re} not found in "${classes}"`);
  return m;
}

describe('LEVEL_STYLES', () => {
  it.each(CEFR_ORDER)('%s: バッジはライト/ダークとも 4.5:1 以上', (level) => {
    const { badge } = LEVEL_STYLES[level];
    const bg = color(pick(badge, /(?:^| )bg-([a-z]+-\d+)/)[1]);
    const fg = color(pick(badge, /(?:^| )text-([a-z]+-\d+)/)[1]);
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);

    const [, darkName, alpha] = pick(badge, /dark:bg-([a-z]+-\d+)\/(\d+)/);
    const darkFg = color(pick(badge, /dark:text-([a-z]+-\d+)/)[1]);
    // バッジが乗る面: カード(gray-800)とページ(gray-900)
    for (const surface of ['gray-800', 'gray-900']) {
      const darkBg = blend(color(darkName), color(surface), Number(alpha) / 100);
      expect(contrast(darkFg, darkBg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(CEFR_ORDER)('%s: グラデーションの両端で白文字が 4.5:1 以上', (level) => {
    const { gradient } = LEVEL_STYLES[level];
    for (const re of [/from-([a-z]+-\d+)/, /to-([a-z]+-\d+)/]) {
      expect(contrast(color('white'), color(pick(gradient, re)[1]))).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('動的 Tailwind クラス名の再発防止', () => {
  const sources = import.meta.glob(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;
  // 例: `from-${color}-500` は Tailwind が検出できず本番ビルドで色が消える。
  const dynamicClass = /(?<![\w-])(?:bg|text|from|via|to|border|ring|fill|stroke)-\$\{[^}]*\}-\d{2,3}/;

  it('src/ にクラス名の文字列組み立てが無い', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    const offenders = Object.entries(sources)
      // コメント中の例示は対象外
      .filter(([, code]) => dynamicClass.test(code.replace(/^\s*(?:\/\/|\/?\*).*$/gm, '')))
      .map(([file]) => file);
    expect(offenders).toEqual([]);
    expect(dynamicClass.test('`from-${info.color}-500`')).toBe(true);
  });
});
