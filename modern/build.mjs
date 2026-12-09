import { build } from 'esbuild';
import { mkdir, copyFile } from 'node:fs/promises';
await mkdir('dist', { recursive: true });
await build({ entryPoints: { app: 'src/app.ts', 'catalog-worker': 'src/catalog-worker.ts', style: 'src/theme.css' }, bundle: true, outdir: 'dist', target: ['chrome70'], platform: 'browser', conditions: ['browser'], external: ['/vendor/*'], minify: true, sourcemap: true, legalComments: 'eof' });
await copyFile('index.html', 'dist/index.html');
