import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';

const project = {
  id: 27,
  name: 'Тестовый проект',
  access: { projectId: 27, edit: true, view: true, operate: true, level: 10 },
};
const data = new Map([
  ['/api/v1/auth/me', { login: 'fixture-operator', admin: true }],
  ['/api/v1/editor/projects', { items: [project] }],
  ['/api/v1/editor/projects/27/scenes', { items: [] }],
]);

const sections = [
  ['/data', '/api/editor/projects', '/api/v1/editor/projects', { items: [] }],
  ['/monitor', '/api/editor/projects', '/api/v1/editor/projects', { items: [] }],
  ['/actions', '/api/editor/projects', '/api/v1/editor/projects', { items: [] }],
  ['/admin', '/api/auth/admin/users', '/api/v1/auth/admin/users', { users: [] }],
  ['/admin/runtime', '/api/runtime/instances', '/api/v1/runtime/instances', { instances: [] }],
  ['/channels', '/api/device/site', '/api/v1/channel/sites', { sites: [] }],
  ['/log', '/api/device/param/layout', '/api/v1/channel/param-types', { types: [] }],
  ['/log', '/api/logs', '/api/v1/channel/journal', { entries: [] }],
];

// Входим без доступных проектов. Для каждого раздела проверяем оба перехода:
// из браузера в BFF и из BFF на конкретный маршрут Rust.
async function verifySections(page, origin, gatewayCalls) {
  for (const path of new Set(sections.map(([path]) => path))) {
    gatewayCalls.clear();
    const routes = sections.filter(([section]) => section === path);
    const responses = routes.map(([, api]) =>
      page.waitForResponse(
        (response) => new URL(response.url()).pathname === api && response.status() === 200,
      ),
    );
    await Promise.all([...responses, page.goto(origin + path)]);
    for (const [, , target] of routes) {
      assert.ok(gatewayCalls.has('GET ' + target), path + ' → ' + target);
    }
  }
}

export async function verifyRustEditor(browser, startServer, inspect) {
  const host = '127.0.0.1';
  const fixtures = new Map(data);
  const gatewayCalls = new Set();
  const gateway = createServer((req, res) => {
    const path = req.url.split('?')[0];
    gatewayCalls.add(req.method + ' ' + path);
    const body = fixtures.get(path);
    res.writeHead(body ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body ?? {}));
  }).listen(0, host);
  await once(gateway, 'listening');
  let app, context;
  try {
    app = await startServer('http://' + host + ':' + gateway.address().port);
    const { origin } = app;
    context = await browser.newContext({
      viewport: { width: 1440, height: 800 },
      colorScheme: 'light',
    });
    await context.addCookies([
      { name: 'rust_access_token', value: 'fixture', url: origin },
      { name: 'rust_access_expires_at', value: String(Date.now() + 600000), url: origin },
    ]);
    await context.addInitScript(() => {
      localStorage.setItem('scada.lastProjectId', '27');
      localStorage.setItem(
        'scada-editor:layout',
        JSON.stringify({ activeTab: 'recipes', leftTab: 'palette' }),
      );
    });
    const unexpected = [];
    await context.routeWebSocket('**/*', (socket) => {
      unexpected.push(socket.url());
      return socket.close();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (error) => unexpected.push(error.message));
    page.on('request', (req) => {
      const path = new URL(req.url()).pathname;
      if (
        /^\/api\/(?:editor\/(?:palette|projects\/\d+\/(?:recipes|procedure-levels)|automation)|automation)/.test(
          path,
        )
      )
        unexpected.push(path);
    });
    page.on('response', (res) => {
      if (new URL(res.url()).pathname.startsWith('/api/') && res.status() >= 400)
        unexpected.push(res.status() + ' ' + res.url());
    });
    await page.goto(origin + '/automation');
    await page.getByRole('heading', { name: 'Автоматизация недоступна в версии Rust' }).waitFor();
    assert.equal(await page.locator('a[href="/automation"]').count(), 0);
    assert.deepEqual(await inspect(page, 'Rust /automation'), []);
    await page.getByRole('link', { name: 'Перейти в редактор схем' }).click();
    await page.getByRole('button', { name: 'Настройки проекта' }).waitFor();
    await page.getByRole('tab', { name: 'Слои', exact: true }).waitFor();
    const palette = page.getByRole('tab', { name: 'Палитра', exact: true });
    await palette.click();
    await page.getByText('Откройте схему для добавления фигур').waitFor();
    await page.getByRole('tab', { name: 'Слои', exact: true }).click();
    await palette.click();
    await page.getByText('Откройте схему для добавления фигур').waitFor();
    assert.equal(await page.getByRole('tab', { name: /Рецепты/ }).count(), 0);
    await page.getByLabel('Проект: Тестовый проект', { exact: true }).click();
    await page.getByRole('button', { name: /Действия проекта/ }).click();
    await page.getByRole('button', { name: 'Переименовать проект' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Уровни процедур' }).count(), 0);
    for (const [, , target, response] of sections) fixtures.set(target, response);
    await verifySections(page, origin, gatewayCalls);
    assert.deepEqual(unexpected, []);
    console.log(
      'Rust: данные, монитор, действия, пользователи, runtime, каналы и журнал проверены через BFF.',
    );
    console.log('Rust: редактор и прямой адрес автоматизации без STOMP и 501.');
  } finally {
    await context?.close();
    app?.server.kill();
    gateway.close();
  }
}
