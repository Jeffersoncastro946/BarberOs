import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  target: 'node20',
  // Shared package ships TS source; bundle it, keep real npm deps external.
  noExternal: ['@barberos/shared'],
  clean: true,
});
