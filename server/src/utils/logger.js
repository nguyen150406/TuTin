const SENSITIVE = /(api[_-]?key|password|passwd|secret|token|authorization|card|otp|cvv|iban|account_?number)/i;

export function redact(value, depth = 0) {
  if (value == null || depth > 4) return value;
  if (typeof value === 'string') return value.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]').slice(0, 500);
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE.test(k) ? '[REDACTED]' : redact(v, depth + 1);
    return out;
  }
  return value;
}

const silent = process.env.NODE_ENV === 'test' || process.env.VITEST;
function emit(level, msg, meta) {
  if (silent && level !== 'error') return;
  const line = { t: new Date().toISOString(), level, msg, ...(meta ? { meta: redact(meta) } : {}) };
  (level === 'error' ? console.error : console.log)(JSON.stringify(line));
}
export const logger = {
  info: (m, meta) => emit('info', m, meta),
  warn: (m, meta) => emit('warn', m, meta),
  error: (m, meta) => emit('error', m, meta),
};
