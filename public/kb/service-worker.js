const CACHE_NAME = 'kb-price-app-v1';
const urlsToCache = [
  '/kb/',
  '/kb/index.html',
  '/kb/main.js',
  '/kb/styles.css',
  '/kb/manifest.json'
];

// Service Worker 설치
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('Opened cache');
        return cache.addAll(urlsToCache);
      })
  );
});

// Service Worker 활성화 및 이전 캐시 정리
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log('Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
});

// 네트워크 요청 가로채기 (Cache First 전략)
self.addEventListener('fetch', (event) => {
  // chrome-extension, chrome, about 등의 스킴은 처리하지 않음
  try {
    const url = new URL(event.request.url);
    if (url.protocol === 'chrome-extension:' || url.protocol === 'chrome:' || url.protocol === 'about:' || url.protocol === 'moz-extension:') {
      return; // 이런 요청은 처리하지 않음
    }
  } catch (e) {
    // URL 파싱 실패 시 처리하지 않음
    return;
  }
  
  // GET 요청만 캐싱
  if (event.request.method !== 'GET') {
    return;
  }
  
  // http/https 요청만 처리
  if (!event.request.url.startsWith('http://') && !event.request.url.startsWith('https://')) {
    return;
  }
  
  event.respondWith(
    caches.match(event.request)
      .then((response) => {
        // 캐시에 있으면 캐시 사용
        if (response) {
          return response;
        }
        // 캐시에 없으면 네트워크 요청
        return fetch(event.request).then((response) => {
          // 유효한 응답인지 확인
          if (!response || response.status !== 200 || response.type !== 'basic') {
            return response;
          }
          
          // 캐싱 가능한 요청인지 다시 확인
          try {
            const url = new URL(event.request.url);
            if (url.protocol === 'chrome-extension:' || url.protocol === 'chrome:' || url.protocol === 'about:' || url.protocol === 'moz-extension:') {
              return response; // 캐싱하지 않고 바로 반환
            }
          } catch (e) {
            return response; // URL 파싱 실패 시 캐싱하지 않음
          }
          
          // 응답 복제 (응답은 한 번만 사용 가능)
          const responseToCache = response.clone();
          caches.open(CACHE_NAME)
            .then((cache) => {
              try {
                cache.put(event.request, responseToCache);
              } catch (error) {
                // 캐싱 실패 시 무시 (chrome-extension 등)
                // 에러를 조용히 무시
              }
            }).catch(() => {
              // 캐시 열기 실패 시 무시
            });
          return response;
        }).catch(() => {
          // 네트워크 오류 시 빈 응답 반환
          return new Response('Network error', { status: 408 });
        });
      })
  );
});

