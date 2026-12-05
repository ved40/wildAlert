import mongoose from 'mongoose';
import { config } from './config.js';
import { createApp } from './app.js';
import { startEscalationLoop } from './services/dispatch.js';

async function main() {
  mongoose.connection.on('disconnected', () => console.warn('[db] disconnected'));
  mongoose.connection.on('reconnected', () => console.log('[db] reconnected'));
  mongoose.connection.on('error', (err) => console.error('[db] error:', err.message));

  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10_000 });
  } catch (err) {
    console.error(`Could not connect to MongoDB at ${config.mongoUri.replace(/\/\/[^@]*@/, '//***@')}`);
    console.error(`Reason: ${err.message}`);
    console.error('Check that MongoDB is running and MONGO_URI in server/.env is correct.');
    process.exit(1);
  }
  // Make sure the 2dsphere indexes exist before we serve geo queries.
  await mongoose.syncIndexes();
  console.log('MongoDB connected');

  const app = createApp();
  const server = app.listen(config.port, () => console.log(`API listening on http://localhost:${config.port}`));
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${config.port} is already in use.` : err.message);
    process.exit(1);
  });
  const loop = startEscalationLoop();

  let closing = false;
  async function shutdown(signal) {
    if (closing) return;
    closing = true;
    console.log(`${signal} received, shutting down…`);
    clearInterval(loop);
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    server.close(async () => {
      await mongoose.disconnect().catch(() => {});
      process.exit(0);
    });
  }
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

process.on('unhandledRejection', (reason) => console.error('Unhandled promise rejection:', reason));
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception, exiting:', err);
  process.exit(1);
});

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
