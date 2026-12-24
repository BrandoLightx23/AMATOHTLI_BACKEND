'use strict';

require('dotenv').config();
const { STATUS_CODES } = require('node:http');
const express = require('express');
const morgan = require('morgan');
const cors = require('cors');
const { createRateLimiter } = require('./lib/rate-limit');

const DEFAULT_PORT = 3000;

function resolvePort(env = process.env) {
  const raw = typeof env.PORT === 'string' ? env.PORT.trim() : env.PORT;
  if (raw === undefined || raw === '') return DEFAULT_PORT;
  const port = /^\d+$/.test(String(raw)) ? Number(raw) : NaN;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new RangeError('PORT debe ser un entero entre 1 y 65535');
  }
  return port;
}

const SECURITY_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=15552000; includeSubDomains',
  'X-DNS-Prefetch-Control': 'off',
  'X-Download-Options': 'noopen',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'X-XSS-Protection': '0',
});

const CORS_OPTIONS = Object.freeze({
  methods: ['GET', 'HEAD', 'OPTIONS'],
});

function securityHeaders(req, res, next) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(name, value);
  }
  next();
}

function pathWithoutQuery(req) {
  const url = req.originalUrl || req.url || '/';
  const queryIndex = url.indexOf('?');
  return queryIndex === -1 ? url : url.slice(0, queryIndex);
}

function accessLogFormat(tokens, req, res) {
  return [
    tokens.method(req, res),
    pathWithoutQuery(req),
    tokens.status(req, res),
    `${tokens['response-time'](req, res)} ms`,
    `- ${tokens.res(req, res, 'content-length') || '-'}`,
  ].join(' ');
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Not Found', message: 'Not Found' });
}

function getErrorStatus(error) {
  const status = Number(error && (error.status ?? error.statusCode));
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status = getErrorStatus(error);
  const message = STATUS_CODES[status] || (status >= 500 ? 'Internal Server Error' : 'Bad Request');
  res.status(status).json({ error: message, message });
}

function resolveTrustProxy(env = process.env) {
  const raw = env.TRUST_PROXY;
  if (raw === undefined || raw === '') return 1;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}

function createApp({ logStream, setup, rateLimit, trustProxy } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy === undefined ? resolveTrustProxy() : trustProxy);
  app.use(securityHeaders);
  app.use(morgan(accessLogFormat, logStream ? { stream: logStream } : {}));
  app.use(cors(CORS_OPTIONS));
  app.use(createRateLimiter(rateLimit));
  app.use(express.json());
  app.use('/api', require('./routes/api'));
  if (typeof setup === 'function') setup(app);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const app = createApp();

if (require.main === module) {
  const port = resolvePort();
  app.listen(port, () => {
    console.log(`Servidor escuchando en http://localhost:${port}`);
  });
}

module.exports = app;
module.exports.createApp = createApp;
module.exports.securityHeaders = securityHeaders;
module.exports.accessLogFormat = accessLogFormat;
module.exports.notFoundHandler = notFoundHandler;
module.exports.errorHandler = errorHandler;
module.exports.resolveTrustProxy = resolveTrustProxy;
module.exports.resolvePort = resolvePort;
