const num = (v, d) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);
const bool = (v, d) => (v === undefined || v === '' ? d : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));

const list = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);

export function loadConfig(env = process.env) {
  const isProd = env.NODE_ENV === 'production';
  return {
    env: env.NODE_ENV || 'development',
    isProd,
    port: num(env.PORT, 4000),
    mongodbUri: env.MONGODB_URI || '',
    mongoDbName: env.MONGODB_DB || 'trustmart',
    allowEmbeddedDb: bool(env.ALLOW_EMBEDDED_DB, false), // dev-only escape hatch; MongoDB Atlas is the default everywhere
    jwtSecret: env.JWT_SECRET || (isProd ? '' : 'dev-only-insecure-secret-change-me'),
    jwtExpiresIn: env.JWT_EXPIRES_IN || '7d',
    corsOrigins: (env.CORS_ALLOWED_ORIGINS || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
    autoSeed: bool(env.AUTO_SEED, !isProd),
    serveClient: bool(env.SERVE_CLIENT, isProd),
    paymentProvider: env.PAYMENT_PROVIDER || 'mock',
    ai: {
      apiKey: env.GEMINI_API_KEY || '',
      model: env.GEMINI_MODEL || 'gemini-3.8-flash',
      maxToolRounds: num(env.AI_MAX_TOOL_ROUNDS, 3),
      maxAgentsPerTurn: num(env.AI_MAX_AGENTS_PER_TURN, 2),
      timeoutMs: num(env.AI_REQUEST_TIMEOUT_SECONDS, 30) * 1000,
      maxOutputTokens: num(env.AI_MAX_OUTPUT_TOKENS, 1200),
      turnsToKeep: num(env.AI_CONVERSATION_TURNS_TO_KEEP, 8),
      maxRetries: num(env.AI_MAX_RETRIES, 2),
      thinkingLevel: env.GEMINI_THINKING_LEVEL || '',
      chatRatePerMinute: num(env.AI_CHAT_RATE_PER_MINUTE, 15),
      // Per-feature key pools: GEMINI_API_KEYS_<FEATURE>=k1,k2 (or GEMINI_API_KEY_<FEATURE>) and optional GEMINI_MODEL_<FEATURE>.
      // Features: BUYER (buyer assistant), SELLER (seller copilot), LISTING (photo -> listing draft), SUPPORT (customer support agent), ADMIN (Trust & Safety agent).
      defaultKeys: [...new Set([env.GEMINI_API_KEY, ...list(env.GEMINI_API_KEYS)].filter(Boolean))],
      pools: Object.fromEntries(['buyer', 'seller', 'listing', 'support', 'admin'].map((f) => { const U = f.toUpperCase(); return [f, { keys: list(env[`GEMINI_API_KEYS_${U}`] || env[`GEMINI_API_KEY_${U}`]), model: env[`GEMINI_MODEL_${U}`] || '' }]; })),
      poolFallbackToDefault: bool(env.AI_POOL_FALLBACK_TO_DEFAULT, true),
    },
    tavilyApiKey: env.TAVILY_API_KEY || '',
    platformFeeRate: num(env.PLATFORM_FEE_RATE, 0.08), // commission on the item price; used only to ESTIMATE revenue impact of fraud cases
    trust: {
      cronSecret: env.CRON_SECRET || '', // Vercel Cron sends "Authorization: Bearer <CRON_SECRET>"
      scanIntervalMinutes: num(env.FRAUD_SCAN_INTERVAL_MINUTES, 0), // long-running server only (0 = off; Vercel uses vercel.json crons)
      alertWebhookUrl: env.FRAUD_ALERT_WEBHOOK_URL || '', // optional Slack/Discord-compatible webhook for new HIGH/CRITICAL cases
    },
  };
}

export const config = loadConfig();
