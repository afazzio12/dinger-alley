import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Moves the (large) script to the end of the page, so "Loading" shows while it downloads. */
const scriptLast: Plugin = {
  name: 'script-last',
  enforce: 'post',
  generateBundle(_, bundle) {
    const page = bundle['index.html'];
    if (page?.type !== 'asset') return;
    const html = String(page.source);
    const start = html.indexOf('<script type="module"');
    const end = html.indexOf('</script>', start) + 9;
    const rest = html.slice(0, start) + html.slice(end);
    const body = rest.lastIndexOf('</body>');
    if (start < 0 || body < 0) throw new Error('script-last: unexpected page layout');
    page.source = rest.slice(0, body) + html.slice(start, end) + rest.slice(body);
  },
};

// The build is one self-contained index.html (Rapier's WASM is inlined too),
// so it runs offline with no server.
export default defineConfig({
  plugins: [viteSingleFile(), scriptLast],
  server: { port: 5173 },
  // The physics sweeps play hundreds of pitches; test files run in parallel.
  test: { testTimeout: 60_000 },
});
