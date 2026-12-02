import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { mockWorkspace } from './fixtures.mjs';

export const TEST_CSP_REPORT_URL = 'https://reports.scada.test/csp';

const cspHeader = 'content-security-policy';

function readNonce(headers, origin) {
  const policy = headers[cspHeader];
  assert.ok(policy, 'Document CSP header');
  assert.equal(headers['content-security-policy-report-only'], undefined);
  const nonce = /script-src [^;]*'nonce-([A-Za-z0-9+/=]+)'/.exec(policy)?.[1];
  assert.ok(nonce, 'Document script-src nonce');
  assert.equal(Buffer.from(nonce, 'base64').length, 16);
  const directives = Object.fromEntries(
    policy.split('; ').map((directive) => {
      const [name, ...values] = directive.split(' ');
      return [name, values];
    }),
  );
  assert.ok(directives['script-src'].includes("'strict-dynamic'"));
  assert.ok(!directives['script-src'].includes("'unsafe-inline'"));
  assert.ok(!directives['script-src'].includes("'unsafe-eval'"));
  const hostname = new URL(origin).hostname;
  assert.deepEqual(directives['connect-src'], [
    "'self'",
    `http://${hostname}:8080`,
    `ws://${hostname}:8080`,
  ]);
  assert.deepEqual(directives['frame-ancestors'], ["'none'"]);
  assert.deepEqual(directives['report-uri'], [TEST_CSP_REPORT_URL]);
  assert.deepEqual(directives['report-to'], ['csp']);
  assert.equal(headers['reporting-endpoints'], `csp="${TEST_CSP_REPORT_URL}"`);
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.match(headers['cache-control'], /(?:no-store|private)/);
  return nonce;
}

async function verifyPublicPage(browser, origin) {
  const page = await browser.newPage({ colorScheme: 'dark' });
  try {
    const first = await page.goto(origin + '/login');
    const nonce = readNonce(first.headers(), origin);
    const inlineScripts = await page
      .locator('script:not([src])')
      .evaluateAll((scripts) => scripts.map((script) => script.nonce));
    assert.ok(inlineScripts.length > 1, 'Next.js and theme inline scripts');
    assert.ok(inlineScripts.every((value) => value === nonce));
    await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
    await page.getByRole('button', { name: 'Показать пароль' }).click();
    await page.getByRole('button', { name: 'Скрыть пароль' }).waitFor();

    const second = await page.reload();
    assert.notEqual(readNonce(second.headers(), origin), nonce, 'Fresh nonce after reload');

    const worker = await page.request.get(origin + '/sandbox/worker.js');
    assert.ok(worker.ok());
    assert.equal(worker.headers()[cspHeader], "default-src 'none'; script-src 'unsafe-eval'");
    assert.equal(worker.headers()['reporting-endpoints'], undefined);
  } finally {
    await page.close();
  }
}

async function verifyWorker(page) {
  const result = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const worker = new Worker('/sandbox/worker.js');
        const timer = setTimeout(() => {
          worker.terminate();
          reject(new Error('Тестовый скрипт не ответил'));
        }, 5000);
        worker.addEventListener(
          'message',
          ({ data }) => {
            clearTimeout(timer);
            worker.terminate();
            resolve(data);
          },
          { once: true },
        );
        worker.addEventListener(
          'error',
          () => {
            clearTimeout(timer);
            worker.terminate();
            reject(new Error('Воркер скриптов не запустился'));
          },
          { once: true },
        );
        worker.postMessage({
          type: 'testBinding',
          requestId: 1,
          binding: {
            id: 'fixture',
            elementKey: 'fixture',
            binding: { id: 'fixture', code: 'setProp("text", "Проверка");' },
            scope: { names: [], tagIdByName: {}, propertyIdByName: {}, invalidNames: [] },
          },
          values: { tags: [], props: [] },
          self: {},
        });
      }),
  );
  assert.equal(result.type, 'testBindingResult');
  assert.ok(!('error' in result.result), JSON.stringify(result.result));
  assert.equal(result.result.intents.length, 1);
}

async function waitForSocket(connection, name) {
  await Promise.race([
    connection,
    delay(5000, undefined, { ref: false }).then(() => {
      throw new Error(`WebSocket ${name} не подключился`);
    }),
  ]);
}

export async function verifyCsp(browser, origin) {
  await verifyPublicPage(browser, origin);

  const context = await browser.newContext();
  try {
    await mockWorkspace(context, origin);
    await context.addInitScript(() => {
      window.cspViolations = [];
      window.addEventListener('securitypolicyviolation', (event) => {
        window.cspViolations.push(event.effectiveDirective);
      });
    });
    const scene = { id: 270, name: 'Тестовая схема' };
    await context.route('**/api/runtime/projects/27/scenes', (route) =>
      route.fulfill({ json: [scene] }),
    );
    await context.route('**/api/runtime/projects/27/scenes/270', (route) =>
      route.fulfill({
        json: { ...scene, project_id: 27, type: 'scene', children: [] },
        headers: { 'X-Release-Version': '1' },
      }),
    );
    await context.route('**/api/runtime/sessions', (route) =>
      route.fulfill({
        json: { sessionId: 'fixture', wsPath: '/ws/runtime/fixture/fixture', ticket: 'fixture' },
      }),
    );
    const editorSocket = Promise.withResolvers();
    const runtimeSocket = Promise.withResolvers();
    await context.routeWebSocket('**/ws/runtime/**', () => runtimeSocket.resolve());
    await context.routeWebSocket('**/ws/editor/websocket', (socket) => {
      socket.onMessage((message) => {
        if (typeof message === 'string' && message.startsWith('CONNECT')) {
          socket.send('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0');
          editorSocket.resolve();
        }
      });
    });
    const page = await context.newPage();
    const response = await page.goto(origin + '/channels');
    readNonce(response.headers(), origin);
    await page.getByRole('link', { name: 'Редактор схем' }).click();
    await page.getByRole('tab', { name: 'Тестовая схема', exact: true }).click();
    await page.getByRole('heading', { name: 'Редактор', exact: true }).waitFor();
    await waitForSocket(editorSocket.promise, 'редактора');
    await page.getByRole('link', { name: 'Монитор' }).click();
    await page.getByRole('radiogroup', { name: 'Режим монитора' }).waitFor();
    await page.getByRole('tab', { name: scene.name, exact: true }).click();
    await waitForSocket(runtimeSocket.promise, 'монитора');
    await verifyWorker(page);
    assert.deepEqual(await page.evaluate(() => window.cspViolations), []);
    console.log('CSP: nonce, вход, навигация, WebSocket и воркер проверены.');
  } finally {
    await context.close();
  }
}
