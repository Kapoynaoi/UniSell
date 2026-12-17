import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createAdminApiRouter } from './server/adminApi';
import { createStudentApiRouter } from './server/studentApi';

const PORT = 3000;
const HOST = '0.0.0.0';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  const unisellImagesDir = path.resolve(process.cwd(), 'unisell/server/public/images');
  const unisellWebDist = path.resolve(process.cwd(), 'unisell/web-dist');
  const unisellVendorAssets = path.join(unisellWebDist, 'assets/vendor');
  const adminDistDir = path.resolve(process.cwd(), 'dist');

  // 1. Static marketplace product images
  app.use('/api/images', express.static(unisellImagesDir));
  app.use('/images', express.static(unisellImagesDir));
  app.use('/UniSell-DOrSUStudMarketPlace/images', express.static(unisellImagesDir));

  // 2. API routes (Admin RBAC API + existing UniSell Student Marketplace API)
  app.use('/api/admin', createAdminApiRouter());
  app.use('/api', createStudentApiRouter());

  // 3. Separate Admin Dashboard SPA at /admin
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd && fs.existsSync(path.join(adminDistDir, 'index.html'))) {
    app.use('/admin', express.static(adminDistDir));
    app.get(['/admin', '/admin/*'], (_req, res) => {
      res.sendFile(path.join(adminDistDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.use((req, res, next) => {
      if (req.path === '/admin') {
        res.redirect(302, '/admin/');
        return;
      }
      if (req.path.startsWith('/admin/')) {
        vite.middlewares(req, res, next);
        return;
      }
      next();
    });

    app.get(['/admin/', '/admin/*'], async (req, res, next) => {
      try {
        const templatePath = path.resolve(process.cwd(), 'index.html');
        let html = await fs.promises.readFile(templatePath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  // 4. Existing UniSell DOrSU Student Marketplace Web App (served unchanged at /)
  app.use('/UniSell-DOrSUStudMarketPlace/assets/node_modules', express.static(unisellVendorAssets));
  app.use('/assets/node_modules', express.static(unisellVendorAssets));
  app.use('/UniSell-DOrSUStudMarketPlace', express.static(unisellWebDist));
  app.use('/', express.static(unisellWebDist));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/admin')) {
      next();
      return;
    }
    if (path.extname(req.path)) {
      res.status(404).end();
      return;
    }
    const indexFile = path.join(unisellWebDist, 'index.html');
    if (fs.existsSync(indexFile)) {
      res.sendFile(indexFile);
      return;
    }
    res.status(503).send('UniSell web bundle not found. Run expo export --platform web.');
  });

  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(`[UniSell Server] ${req.method} ${req.originalUrl} error:`, err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Internal server error.' });
  });

  app.listen(PORT, HOST, () => {
    console.log(`UniSell server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start UniSell server:', err);
  process.exit(1);
});
