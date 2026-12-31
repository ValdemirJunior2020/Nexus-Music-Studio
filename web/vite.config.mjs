import {defineConfig} from 'vite';
const proxy = {
  target: 'http://127.0.0.1:8787',
  changeOrigin: true,
  configure(server) {
    server.on('proxyReq', (out, incoming) => {
      if (['http://127.0.0.1:5173','http://localhost:5173'].includes(incoming.headers.origin)) {
        out.setHeader('Origin','http://127.0.0.1:8787');
      }
    });
  }
};
export default defineConfig({
  base: '/studio/',
  server: {host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: {'/health': proxy, '/library': proxy, '/lyrics': proxy, '/generate': proxy, '/jobs': proxy, '/auth': proxy}}
});
