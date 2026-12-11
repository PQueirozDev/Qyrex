// Versão halftone do ícone do site: lê a pixel art 32×32 (assets/icon-pixel.svg)
// e troca cada pixel por 2×2 pontos na cor original, sobre fundo preto, com o raio seguindo o
// brilho (mesma regra do preset "halftone" do devault ascii: 16 níveis, r ∝ √brilho,
// contraste +20).
//
// Uso: node site/pixel/halftone-icon.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.resolve(here, "../assets");
const SRC = path.join(ASSETS, "icon-pixel.svg");
const OUT = path.join(ASSETS, "icon.svg");

const N = 32;
const SUB = 2; // pontos por pixel em cada eixo
const CONTRAST = 20;
const LEVELS = 16;
const R_MAX = 0.5 * 0.95;

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// null = pixel transparente (cantos arredondados do ícone)
const grid = Array.from({ length: N }, () => Array(N).fill(null));
const rect = /<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" fill="(#[0-9a-f]{6})"\/>/g;
for (const [, x, y, w, h, fill] of fs.readFileSync(SRC, "utf8").matchAll(rect)) {
  const [r, g, b] = hex(fill);
  // luma em gama, como o gerador lê os pixels do canvas
  const L = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  for (let j = +y; j < +y + +h; j++) for (let i = +x; i < +x + +w; i++) grid[j][i] = { L, fill };
}

const k = 1 + CONTRAST / 100;
const S = N * SUB;
const byColor = new Map(); // agrupa os pontos por cor para o SVG ficar menor
let count = 0;
for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    if (grid[y][x] === null) continue;
    const { L, fill } = grid[y][x];
    const v = Math.min(1, Math.max(0, (L - 0.5) * k + 0.5));
    const level = Math.round(v * (LEVELS - 1)) / (LEVELS - 1);
    const r = R_MAX * Math.sqrt(level);
    if (r < 0.06) continue;
    for (let sy = 0; sy < SUB; sy++)
      for (let sx = 0; sx < SUB; sx++, count++)
        byColor.set(fill, (byColor.get(fill) ?? "") + `<circle cx="${x * SUB + sx + 0.5}" cy="${y * SUB + sy + 0.5}" r="${r.toFixed(3)}"/>`);
  }
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="512" height="512">
<!-- Qyrex: capivara no onsen em halftone (gerado por site/pixel/halftone-icon.mjs a partir de icon-pixel.svg) -->
<rect width="${S}" height="${S}" rx="${4.5 * SUB}" fill="#000"/>
${[...byColor].map(([fill, dots]) => `<g fill="${fill}">${dots}</g>`).join("\n")}
</svg>
`;
fs.writeFileSync(OUT, svg);
console.log(`ok: ${OUT} (${count} pontos)`);
