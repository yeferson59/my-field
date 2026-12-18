const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Solo para la vista previa en el navegador: SQLite en web necesita wasm y estos encabezados.
config.resolver.assetExts.push('wasm');
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  middleware(req, res, next);
};

module.exports = config;
