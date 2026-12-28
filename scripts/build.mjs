// Build entry point. Node 18 has no global crypto, which a transitive minifier dependency
// expects; polyfill it before loading Vite so `npm run build` works on Node 18+ and Node 22+.
import { webcrypto } from 'node:crypto';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
if (!process.env.NODE_ENV) process.env.NODE_ENV = 'production';

const { build } = await import('vite');
await build();
