
import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  // Application configuration
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),

  PORT: z.coerce.number().int().positive().default(4000),

  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
    .default('info'),

  CORS_ORIGINS: z.string().default(''),

  // Database configuration
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  // Authentication configuration
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters'),

  JWT_EXPIRES_IN: z.string().default('7d'),

  // Optional until a public QR reporting website is configured.
  PUBLIC_REPORT_BASE_URL: z.string().url().refine((value) => {
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash && url.pathname === "/";
    } catch { return false; }
  }, "Use an HTTP(S) origin without a path, credentials, query or fragment").optional(),

  // Waste Prediction AI configuration
  AI_SERVICE_BASE_URL: z
    .string()
    .url()
    .refine(
      (value) => /^https?:\/\//i.test(value),
      'AI service URL must use HTTP or HTTPS',
    )
    .transform((value) => value.replace(/\/+$/, ''))
    .default('http://127.0.0.1:8000'),

  AI_INTERNAL_API_KEY: z.string().min(1).optional(),

  AI_REQUEST_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .max(300000)
    .default(10000),

  AI_REFRESH_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .max(300000)
    .default(60000),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error(
    'Invalid environment variables:',
    parsed.error.flatten().fieldErrors,
  );

  process.exit(1);
}

export const env = {
  ...parsed.data,

  corsOrigins: parsed.data.CORS_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  isProd: parsed.data.NODE_ENV === 'production',
};
