import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, '..');

await esbuild.build({
  entryPoints: [path.join(apiRoot, 'dist', 'netlify.js')],
  outfile: path.join(apiRoot, 'dist', 'netlify-bundle.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  // Inline @veridger/shared (workspace symlink) while keeping real npm packages external
  external: [
    '@google/genai',
    '@netlify/blobs',
    'dotenv',
    'dotenv/*',
    'google-auth-library',
    'hono',
    'hono/*',
    'jose',
    'pg',
    'pg-native',
    'zod',
  ],
});

console.log('[veridger-api] Bundled dist/netlify-bundle.mjs with @veridger/shared inlined.');
