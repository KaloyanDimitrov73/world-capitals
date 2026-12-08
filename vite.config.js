import { defineConfig } from 'vite';

// Relative base so the build works from any sub-path (e.g. GitHub Pages
// project sites at https://<user>.github.io/<repo>/).
export default defineConfig({
  base: './',
});
