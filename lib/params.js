'use strict';

const STRICT_INTEGER_PATTERN = /^-?\d+$/;

const YEAR_MIN = -10000;
const YEAR_MAX = 10000;

class ParamValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ParamValidationError';
    this.status = 400;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function getQuery(req) {
  return isPlainObject(req && req.query) ? req.query : {};
}

function getPathParams(req) {
  return isPlainObject(req && req.params) ? req.params : {};
}

function requireSingleString(value, name) {
  if (Array.isArray(value)) {
    throw new ParamValidationError(`Parámetro ${name} repetido o inválido`);
  }
  if (typeof value !== 'string') {
    throw new ParamValidationError(`Parámetro ${name} inválido`);
  }
  return value;
}

function readString(query, name, { required = false } = {}) {
  const value = query[name];
  if (value === undefined) {
    if (required) throw new ParamValidationError(`Parámetro ${name} requerido`);
    return undefined;
  }
  return requireSingleString(value, name);
}

function readEnum(query, name, allowed, { defaultValue } = {}) {
  const value = readString(query, name);
  if (value === undefined) return defaultValue;
  if (!allowed.includes(value)) {
    throw new ParamValidationError(`Parámetro ${name} inválido`);
  }
  return value;
}

function readBoolean(query, name, { defaultValue = false } = {}) {
  const value = readString(query, name);
  if (value === undefined) return defaultValue;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  throw new ParamValidationError(`Parámetro ${name} inválido`);
}

function parseStrictInteger(value, name, {
  min = -Number.MAX_SAFE_INTEGER,
  max = Number.MAX_SAFE_INTEGER,
  required = false,
} = {}) {
  if (value === undefined) {
    if (required) throw new ParamValidationError(`Parámetro ${name} requerido`);
    return undefined;
  }
  const text = requireSingleString(value, name);
  if (!STRICT_INTEGER_PATTERN.test(text)) {
    throw new ParamValidationError(`Parámetro ${name} inválido`);
  }
  const number = Number(text);
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    throw new ParamValidationError(`Parámetro ${name} fuera de rango`);
  }
  return number;
}

function readInt(query, name, options = {}) {
  return parseStrictInteger(query[name], name, options);
}

function readPathInt(params, name, options = {}) {
  return parseStrictInteger(params[name], name, { ...options, required: true });
}

function sendParamError(res, error) {
  if (!(error instanceof ParamValidationError)) return false;
  res.status(400).json({ error: error.message, message: error.message });
  return true;
}

module.exports = {
  ParamValidationError,
  YEAR_MIN,
  YEAR_MAX,
  getQuery,
  getPathParams,
  readString,
  readEnum,
  readBoolean,
  readInt,
  readPathInt,
  sendParamError,
};
