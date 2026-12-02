import { z } from 'zod';

try {
  process.loadEnvFile();
} catch {
  // Environment variables may already be provided by the host/container.
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  APP_URL: z.string().default('http://localhost:5173'),
  API_URL: z.string().default('http://localhost:5000'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(16).default('dev-local-auth-secret-change-in-production'),
  REFRESH_TOKEN_SECRET: z.string().min(16).default('dev-local-refresh-secret-change-in-production'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  LOCAL_AI_ENABLED: z.string().default('false'),
  OLLAMA_BASE_URL: z.string().default('http://ollama:11434'),
  OCR_SERVICE_URL: z.string().default('http://ocr:8081'),
  SMS_PROVIDER: z.string().optional().default(''),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(25),
  SMTP_SECURE: z.string().optional().default('false'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().optional().default('DP FleetCore <info@dpfleetcore.com>'),
  // Silent translation of pasted client messages with a free provider (D-24). Off by default.
  TRANSLATION_ENABLED: z.string().default('false'),
  TRANSLATION_PROVIDER: z.enum(['libretranslate', 'mymemory']).default('libretranslate'),
  LIBRETRANSLATE_URL: z.string().optional().default(''),
  LIBRETRANSLATE_API_KEY: z.string().optional().default(''),
  MYMEMORY_EMAIL: z.string().optional().default(''),
  DEFAULT_LANGUAGE: z.enum(['fr-CA', 'en-CA']).default('fr-CA'),
  DEFAULT_TIMEZONE: z.string().default('America/Toronto'),
});

export const env = envSchema.parse(process.env);
export const corsOrigins = env.CORS_ORIGINS.split(',')
  .map((s) => s.trim())
  .filter(Boolean);
