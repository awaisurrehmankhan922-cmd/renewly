import type { AppConfig } from './app.ts';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See apps/api/.env.example.`);
  return value;
}

export function loadConfig(): AppConfig & { databaseUrl: string } {
  const jwtSecret = required('JWT_SECRET');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  return {
    databaseUrl: required('DATABASE_URL'),
    jwtSecret,
    appUrl: process.env.APP_URL ?? 'http://localhost:5173',
    corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
    cronSecret: process.env.CRON_SECRET ?? '',
    scanDailyLimit: Number(process.env.SCAN_DAILY_LIMIT ?? 10),
    scanDailyLimitDemo: Number(process.env.SCAN_DAILY_LIMIT_DEMO ?? 3),
    scanMonthlyLimit: Number(process.env.SCAN_MONTHLY_LIMIT ?? 450),
  };
}
