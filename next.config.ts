import type { NextConfig } from 'next';

/**
 * Политика воркера-песочницы скриптов схем (`public/sandbox/worker.js`, #20 п. 1): у кода схемы
 * нет ни сети (`connect-src` через `default-src 'none'` — `fetch`, WebSocket, …), ни загрузки
 * скриптов (`import()`, `importScripts` — ни один источник не разрешён). `'unsafe-eval'` — сами
 * скрипты схем компилируются через `new Function`. Это второй слой: первый — `lockDownWorkerScope`.
 * Действует, только пока воркер загружается по своему адресу, а не из blob-URL.
 */
const sandboxWorkerHeaders = [
  { key: 'Content-Security-Policy', value: "default-src 'none'; script-src 'unsafe-eval'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
];

const securityHeaders = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  output: 'standalone',
  // `X-Powered-By: Next.js` подсказывал, чем и какой версией атаковать.
  poweredByHeader: false,
  // Ошибки типов роняют сборку: их 0, и ошибка в проверке прав не пройдёт незамеченной
  // (#20 п. 5). Раньше здесь стоял `ignoreBuildErrors: true`.
  async headers() {
    // Базовые заголовки для API и файлов. Полная политика страниц задаётся в proxy.ts.
    return [
      { source: '/:path((?!sandbox/(?:worker|rust)\\.js$).*)', headers: securityHeaders },
      { source: '/sandbox/rust.js', headers: sandboxWorkerHeaders },
      { source: '/sandbox/worker.js', headers: sandboxWorkerHeaders },
    ];
  },
};

export default nextConfig;
