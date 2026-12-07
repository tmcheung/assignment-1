import { z } from 'zod';

const Env = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  HISTORY_COUNT: z.coerce.number().int().min(0).max(1000).default(20),
});

export type Config = { port: number; redisUrl: string; historyCount: number };

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  const e = Env.parse(env);
  return { port: e.PORT, redisUrl: e.REDIS_URL, historyCount: e.HISTORY_COUNT };
};
