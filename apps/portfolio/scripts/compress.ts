import { globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

/**
 * Compresses a built site as far as it goes, once, for nginx to send it as it
 * is: `node compress.ts <site> <folder of brotli>`. The gzip files are beside
 * the others, for who takes no brotli.
 */
const FILES = "**/*.{html,js,css,glb,svg,xml,json,txt,wasm,bin,shape}";
const LEAST_BYTES = 1000;
/** Less is not worth unpacking. */
const MOST_SHARE = 0.97;
const LARGEST_WINDOW_BITS = 24;

const [site, brotliFolder] = process.argv.slice(2);

if (site === undefined || brotliFolder === undefined) {
  throw new Error("node compress.ts <site> <folder of brotli>");
}

const toBrotli = (bytes: Uint8Array): Uint8Array =>
  brotliCompressSync(bytes, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
      [constants.BROTLI_PARAM_LGWIN]: LARGEST_WINDOW_BITS,
      [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
    },
  });

const total = { files: 0, plain: 0, gzip: 0, brotli: 0 };

for (const path of globSync(FILES, { cwd: site })) {
  const bytes = readFileSync(join(site, path));
  const gzip = gzipSync(bytes, { level: constants.Z_BEST_COMPRESSION });
  const brotli = toBrotli(bytes);

  if (bytes.length < LEAST_BYTES || brotli.length > bytes.length * MOST_SHARE) {
    continue;
  }

  mkdirSync(dirname(join(brotliFolder, path)), { recursive: true });
  writeFileSync(join(brotliFolder, path), brotli);
  writeFileSync(join(site, `${path}.gz`), gzip);
  total.files += 1;
  total.plain += bytes.length;
  total.gzip += gzip.length;
  total.brotli += brotli.length;
}

console.log(
  `${total.files} files: ${total.plain} bytes, ${total.gzip} in gzip, ${total.brotli} in brotli`,
);
