const http = require('node:http');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Drizzle migrations are .sql files bundled as source.
config.resolver.sourceExts.push('sql');
// expo-sqlite on web loads SQLite as WebAssembly.
config.resolver.assetExts.push('wasm');

// SQLite-WASM needs SharedArrayBuffer (COOP/COEP headers). Expo only applies the
// expo-router `headers` from app.json for static/server output, and serves
// index.html before this middleware, so patch writeHead for the dev server.
const { headers } = require('./app.json').expo.plugins.find((p) => p[0] === 'expo-router')[1];
config.server.enhanceMiddleware = (middleware) => {
  const { writeHead } = http.ServerResponse.prototype;
  http.ServerResponse.prototype.writeHead = function (...args) {
    for (const [name, value] of Object.entries(headers)) this.setHeader(name, value);
    return writeHead.apply(this, args);
  };
  return middleware;
};

module.exports = config;
