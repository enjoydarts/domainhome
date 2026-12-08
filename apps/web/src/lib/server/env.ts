import { env } from 'cloudflare:workers';
import { d1Executor, decodeKey, type D1Like, type Executor } from '@domainhome/core';

export type AppEnv = typeof env;

export function bindings(): AppEnv {
  return env;
}

export function database(): Executor {
  return d1Executor(env.DB as D1Like);
}

export function credentialKey(): Uint8Array {
  if (!env.CREDENTIALS_KEY) throw new Error('missing_env');
  return decodeKey(env.CREDENTIALS_KEY);
}

export function webauthn(): { rpId: string; origin: string } {
  if (!env.WEBAUTHN_RP_ID || !env.WEBAUTHN_ORIGIN) throw new Error('missing_env');
  return { rpId: env.WEBAUTHN_RP_ID, origin: env.WEBAUTHN_ORIGIN };
}
