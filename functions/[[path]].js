/**
 * Cloudflare Pages Function: отдаёт статику из public/.
 *
 * Приложению не нужен backend: прогресс живёт в хабе (Durable Object),
 * а здесь — только файлы игры. Функция полезна как явная точка деплоя:
 * Pages автоматически подхватывает и корень сайта, и /js, /assets.
 */
export async function onRequest(context) {
  const url = new URL(context.request.url);
  let path = decodeURIComponent(url.pathname);
  if (path === '/' || path === '') path = '/index.html';
  const response = await context.env.ASSETS.fetch(new Request(new URL(path, url), context.request));
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return new Response(response.body, { status: response.status, headers });
}
