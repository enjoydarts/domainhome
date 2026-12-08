import { adminForSession, sha256Hex } from '@domainhome/core';
import { json } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { database } from '#lib/server/env';

const OPEN = [/^\/api\/auth\//, /^\/api\/preferences$/];

function stamp(response: Response, path: string): Response {
  response.headers.set('x-content-type-options', 'nosniff');
  response.headers.set('referrer-policy', 'no-referrer');
  response.headers.set('x-frame-options', 'DENY');
  response.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  if (path.startsWith('/app') || path.startsWith('/api') || path === '/p' || path === '/') {
    response.headers.set('cache-control', 'no-store');
  }
  return response;
}

export const handle: Handle = async ({ event, resolve }) => {
  const localeCookie = event.cookies.get('dh_locale');
  event.locals.locale = localeCookie === 'en' ? 'en' : 'ja';
  const themeCookie = event.cookies.get('dh_theme');
  event.locals.theme = themeCookie === 'light' || themeCookie === 'dark' || themeCookie === 'system' ? themeCookie : 'system';
  event.locals.adminId = null;
  const token = event.cookies.get('dh_session');
  if (token) {
    event.locals.adminId = await adminForSession(database(), await sha256Hex(token), new Date().toISOString());
  }
  const path = event.url.pathname;
  const open = OPEN.some((pattern) => pattern.test(path));
  if ((path.startsWith('/app') || path.startsWith('/api/')) && !open && !event.locals.adminId) {
    if (path.startsWith('/api/')) return stamp(json({ error: 'session' }, { status: 401 }), path);
    return stamp(new Response(null, { status: 303, headers: { location: '/login' } }), path);
  }
  const response = await resolve(event, {
    transformPageChunk: ({ html }) => html.replace('%lang%', event.locals.locale)
  });
  return stamp(response, path);
};
