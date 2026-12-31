import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';

// PSL_DATA=probne builds the page with test data (a fourth product and sample
// films) into its own folder, so nothing from tests/ can reach dist/.
const probne = process.env.PSL_DATA === 'probne';
const file = (path) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  outDir: probne ? './dist-probne' : './dist',
  devToolbar: { enabled: false },
  vite: {
    // The tests set STRICT_PORT: a busy port is then an error, not a quiet move to the next one.
    preview: { strictPort: process.env.STRICT_PORT === '1' },
    resolve: {
      alias: {
        '#work': file(probne ? './tests/fixtures/work.ts' : './src/data/work.ts'),
        '#shot-comparison': file(probne ? './tests/fixtures/shot-comparison.ts' : './src/data/shot-comparison.ts'),
      },
    },
  },
});
