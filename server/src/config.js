const num = (v, d) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);
const bool = (v, d) => (v === undefined || v === '' ? d : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));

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
    },
    tavilyApiKey: env.TAVILY_API_KEY || '',
  };
}

export const config = loadConfig();
