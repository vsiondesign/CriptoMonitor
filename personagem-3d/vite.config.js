import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    {
      name: 'glb-proxy',
      configureServer(server) {
        server.middlewares.use('/api/glb-proxy', async (req, res, next) => {
          try {
            const urlObj = new URL(req.url, 'http://localhost');
            const targetUrl = urlObj.searchParams.get('url');
            if (!targetUrl) {
              res.statusCode = 400;
              res.end('Missing url');
              return;
            }
            const upstream = await fetch(targetUrl);
            if (!upstream.ok) {
              res.statusCode = upstream.status;
              res.end(await upstream.text());
              return;
            }
            res.setHeader('Content-Type', upstream.headers.get('content-type') || 'model/gltf-binary');
            const buf = Buffer.from(await upstream.arrayBuffer());
            res.end(buf);
          } catch (err) {
            next(err);
          }
        });
      },
    },
  ],
  server: {
    proxy: {
      '/api/tripo': {
        target: 'https://api.tripo3d.ai/v2/openapi',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/tripo/, ''),
      },
    },
  },
});
