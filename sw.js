// GitHub Pages는 브라우저가 파일을 10분 동안 저장해 두게 한다.
// 사이트 파일을 쓸 때마다 최신인지 서버에 확인해, 업데이트가 바로 보이고 새 파일과 예전 파일이 섞이지 않게 한다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  e.respondWith(latest(request));
});

async function latest(request) {
  let response;
  try {
    response = await fetch(request, { cache: 'no-cache' });
  } catch {
    // 연결이 끊겼으면 저장해 둔 파일이라도 보여준다.
    response = await fetch(request, { cache: 'force-cache' });
  }
  if (response.status !== 200) return response;
  // 브라우저가 메모리에 둔 파일을 확인 없이 다시 쓰지 않게 한다.
  const headers = new Headers(response.headers);
  headers.set('cache-control', 'no-cache');
  return new Response(response.body, { status: 200, headers });
}
