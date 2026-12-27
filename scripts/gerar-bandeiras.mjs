// Gera os escudos das seleções (public/bandeiras/<código>.svg): a bandeira do
// país recortada no escudo dourado do app. As imagens já estão no repositório;
// só é preciso rodar de novo se mudar o desenho ou scripts/selecoes.json:
//
//   npm i --no-save flag-icons svgo && node scripts/gerar-bandeiras.mjs
//
// Bandeiras: flag-icons (https://github.com/lipis/flag-icons), licença MIT.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { optimize } from "svgo";

const OUT = "public/bandeiras";
const countries = JSON.parse(readFileSync("scripts/selecoes.json", "utf8"));

/** Brasões muito detalhados pesam demais em SVG: acima disso, viram imagem. */
const MAX_BYTES = 12_000;

const FRAME = "M9 2.5h30a6 6 0 0 1 6 6V33L24 51.5 3 33V8.5a6 6 0 0 1 6-6Z";
const FIELD = "M10 6h28a4 4 0 0 1 4 4v21.6L24 47.4 6 31.6V10a4 4 0 0 1 4-4Z";

/** `flag` ocupa um quadrado um pouco mais largo que o campo do escudo. */
const shield = (flag) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 48 54">
<clipPath id="escudo"><path d="${FIELD}"/></clipPath>
<path d="${FRAME}" fill="#f2c230" stroke="#0a1a52" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M9 4.2h30a4.3 4.3 0 0 1 4.3 4.3V11H4.7V8.5A4.3 4.3 0 0 1 9 4.2Z" fill="#ffe58a" opacity=".7"/>
<g clip-path="url(#escudo)">${flag}</g>
<path d="M10 6h28a4 4 0 0 1 4 4v7.5H6V10a4 4 0 0 1 4-4Z" fill="#fff" opacity=".14"/>
<path d="${FIELD}" fill="none" stroke="#0a1a52" stroke-width="1.3" stroke-linejoin="round"/>
</svg>`;

const minify = (svg) =>
  optimize(svg, { multipass: true, floatPrecision: 2, plugins: ["preset-default"] }).data;

// a licença das bandeiras vai junto com elas
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
copyFileSync("node_modules/flag-icons/LICENSE", `${OUT}/LICENSE.txt`);
let total = 0;
for (const { code } of countries) {
  const file = `node_modules/flag-icons/flags/1x1/${code}.svg`;
  const raw = readFileSync(file, "utf8");
  const inner = raw.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  let svg = minify(
    shield(`<svg x="3" y="6" width="42" height="42" viewBox="0 0 512 512">${inner}</svg>`),
  );
  if (svg.length > MAX_BYTES) {
    const image = await sharp(file, { density: 144 }).resize(320, 320).webp({ quality: 84 }).toBuffer();
    svg = minify(
      shield(
        `<image x="3" y="6" width="42" height="42" href="data:image/webp;base64,${image.toString("base64")}"/>`,
      ),
    );
  }
  writeFileSync(`${OUT}/${code}.svg`, svg);
  total += svg.length;
}
console.log(`${countries.length} bandeiras, ${Math.round(total / 1024)} KB`);
