const http = require('node:http');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Drizzle migrations are .sql files bundled as source.
config.resolver.sourceExts.push('sql');
// expo-sqlite on web loads SQLite as WebAssembly.
config.resolver.assetExts.push('wasm');

// SQLite-WASM needs SharedArrayBuffer, which needs these headers in dev too
// (netlify.toml sets them in production). Expo serves index.html from its own
// middleware before this one, so set them on every response of the dev server.
// enhanceMiddleware only runs when the dev server starts, never in exports.
config.server.enhanceMiddleware = (middleware) => {
  const proto = http.ServerResponse.prototype;
  if (!proto.writeHead.isolated) {
    const writeHead = proto.writeHead;
    proto.writeHead = function (...args) {
      this.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
      this.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      return writeHead.apply(this, args);
    };
    proto.writeHead.isolated = true;
  }
  return middleware;
};

module.exports = config;
