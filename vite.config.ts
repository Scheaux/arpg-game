import { defineConfig } from 'vite';
// base: the finished game finds its files in any folder, also in the one GitHub Pages puts it in
export default defineConfig({ base: './', server: { port: 5173, strictPort: true }, build: { target: 'esnext' } });
