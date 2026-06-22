import { builtinModules } from 'node:module';
import path from 'node:path';
import { defineConfig } from 'vite';

// @archora/core ships raw TypeScript (its package exports point at src/*.ts),
// so it must be transpiled and bundled here rather than left external. Its own
// runtime deps (@vue/compiler-sfc, typescript, ignore) and our MCP/runtime deps
// stay external and resolve from node_modules at run time.
const nodeBuiltins = builtinModules.flatMap((name) => [name, `node:${name}`]);
const runtimeExternals = [
  '@modelcontextprotocol/sdk',
  '@vue/compiler-sfc',
  'typescript',
  'ignore',
  'chokidar',
  'zod',
];

export default defineConfig({
  resolve: {
    alias: {
      '@archora/core': path.resolve(__dirname, 'node_modules/@archora/core/src'),
    },
  },
  ssr: {
    noExternal: ['@archora/core'],
  },
  build: {
    emptyOutDir: true,
    outDir: 'dist',
    ssr: 'src/index.ts',
    target: 'node20',
    rollupOptions: {
      external: [
        ...nodeBuiltins,
        ...runtimeExternals,
        ...runtimeExternals.map((name) => new RegExp(`^${name}/`)),
      ],
      output: {
        entryFileNames: 'index.js',
        banner: '#!/usr/bin/env node',
      },
    },
  },
});
