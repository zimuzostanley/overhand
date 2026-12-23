import { defineConfig } from 'vite';

// Relative paths, so the build runs from any folder it is put in.
export default defineConfig({ base: './', worker: { format: 'es' }, build: { target: 'es2023', assetsInlineLimit: 0 } });
