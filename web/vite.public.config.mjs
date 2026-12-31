import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
export default defineConfig({
  root:fileURLToPath(new URL('./public-site',import.meta.url)),
  publicDir:'static',
  base:'/',
  build:{outDir:'../public-dist',emptyOutDir:true}
});
