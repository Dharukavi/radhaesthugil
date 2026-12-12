import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDatabase, databaseReady } from './config/database.js';
import { storeRouter } from './routes/store.routes.js';
import { storeConfig } from './config/store.js';
import { parseTrustProxy } from './config/trust-proxy.js';

const app = express();
const port = Number(process.env['PORT'] ?? 3000);
const clientOrigin = process.env['CLIENT_ORIGIN'] ?? 'http://localhost:4500';
const here = path.dirname(fileURLToPath(import.meta.url));
const clientBuild = path.resolve(here, '../../client/dist/radhe-thugil/browser');

app.disable('x-powered-by');
// Behind a hosting proxy, set TRUST_PROXY so request.ip is the shopper's IP (see config/trust-proxy.ts).
app.set('trust proxy', parseTrustProxy());
app.use(cors({ origin: clientOrigin }));
app.use(express.json({ limit: '20kb' }));

app.get('/api/health', (_request, response) => response.json({ status: 'ok', database: databaseReady ? 'connected' : 'unavailable', catalogue: databaseReady ? 'database' : 'starter-preview', region: storeConfig.region, currency: storeConfig.currency }));
app.use('/api', storeRouter);

if (process.env['NODE_ENV'] === 'production') {
  app.use(express.static(clientBuild));
  app.get(/^(?!\/api(?:\/|$)).*/, (_request, response) => response.sendFile(path.join(clientBuild, 'index.html')));
}

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  console.error(error);
  response.status(500).json({ message: 'Something went wrong while looking after your order. Please try again.' });
});

// MongoDB is optional (only the local /api/products and /api/orders use it). In production it is
// used only when MONGODB_URI is set, so the storefront runs on hosts without a database.
const mongoUri = process.env['MONGODB_URI'] || (process.env['NODE_ENV'] === 'production' ? '' : 'mongodb://127.0.0.1:27017/radhe_thugil');
app.listen(port, () => console.info(`Radhe’s Thugil API is listening on port ${port} (${storeConfig.country}, ${storeConfig.currency}).`));

async function connectWithRetry(): Promise<void> {
  try {
    await connectDatabase(mongoUri);
  } catch (error) {
    console.warn('MongoDB is not ready. Serving the starter catalogue and retrying in 5 seconds.', error instanceof Error ? error.message : error);
    const retry = setTimeout(() => { void connectWithRetry(); }, 5000);
    retry.unref();
  }
}

if (mongoUri) void connectWithRetry();
else console.info('MONGODB_URI is not set: serving the DigiSmartShoppe storefront without the local database.');
