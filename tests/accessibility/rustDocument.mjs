import { verifyMonitorMenu } from './rustMonitorMenu.mjs';
import { exportSceneFile, importSceneFile } from './rustSceneFile.mjs';
import { verifyAppearance, checkAppearance } from './rustAppearance.mjs';
import { verifyGroup } from './rustGroup.mjs';
import { verifyConversion } from './rustComponentConversion.mjs';
import { chooseFrame, verifyFrames, verifyChildFrame } from './rustFrames.mjs';
import { verifyComponentScripts, verifyActionEvent } from './rustComponentScripts.mjs';
import { verifyComponentTags } from './rustComponentTags.mjs';
import { mockEditorWatch } from './rustEditorWatch.mjs';
import { verifyTemplateGroups } from './rustTemplateGroups.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';

// Для формы настроек нужен Rust-режим серверного layout. Все данные тестовые.
export async function verifyRustDocument(browser, freePort, waitForServer) {
  const host = '127.0.0.1';
  const port = await freePort();
  const origin = 'http://' + host + ':' + port;
  const sceneWrites = [];
  let scene, savedView, savedRoot, template;

  const mock = createServer(async (q, s) => {
    s.setHeader('content-type', 'application/json');
    if (q.url.startsWith('/api/v1/editor/templates') && q.method === 'POST') {
      let body = '';
      for await (const chunk of q) body += chunk;
      template = {
        doc: JSON.parse(body),
        group: new URL(q.url, 'http://localhost').searchParams.get('group'),
      };
      s.statusCode = 201;
      s.setHeader('Location', '/api/v1/editor/templates/92');
      return s.end('{}');
    }
    const create = q.url.endsWith('/scenes') && q.method === 'POST';
    const save = q.url.endsWith('/scenes/12') && q.method === 'PUT';
    if (create || save) {
      let body = '';
      for await (const chunk of q) body += chunk;
      const payload = JSON.parse(body);
      if (save) {
        sceneWrites.push(payload);
        savedView = payload.document.canvas.monitorView;
        savedRoot = payload.document.root;
      }
      if (save)
        return s.end(
          JSON.stringify({ document: payload.document, version: { versionNo: 2, kind: 'manual' } }),
        );
      const document = payload;
      scene = { id: 12, name: document.name, versionNo: 1 };
      s.statusCode = 201;
      s.setHeader('Location', '/api/v1/editor/scenes/12');
      return s.end(JSON.stringify({ document, version: { versionNo: 1, kind: 'manual' } }));
    }
    if (q.url.endsWith('/scenes')) return s.end(JSON.stringify({ items: scene ? [scene] : [] }));
    s.end(
      JSON.stringify(
        q.url.includes('/auth/me')
          ? { login: 'engineer', admin: true, templateLibrary: true }
          : { items: [] },
      ),
    );
  }).listen(0, host);
  await once(mock, 'listening');
  const proc = spawn(process.execPath, ['.next/standalone/server.js'], {
    env: {
      ...process.env,
      PORT: String(port),
      HOSTNAME: host,
      RUST_GATEWAY_URL: 'http://' + host + ':' + mock.address().port,
    },
    stdio: 'inherit',
    windowsHide: true,
  });

  try {
    await waitForServer(origin, proc);
    const context = await browser.newContext({
      locale: 'ru-RU',
      viewport: { width: 1440, height: 900 },
      colorScheme: 'light',
    });
    try {
      await context.addCookies([
        { name: 'rust_access_token', value: 'fixture', url: origin },
        { name: 'rust_access_expires_at', value: String(Date.now() + 3600000), url: origin },
      ]);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));

      await context.addInitScript(() => localStorage.setItem('scada.lastProjectId', '27'));
      const project = {
        id: 27,
        name: 'Насосная станция',
        createdAt: '2026-01-02T10:00:00Z',
        access: { projectId: 27, edit: true, operate: true, view: true, level: 5 },
      };
      const doc = {
        v: 1,
        addressPrefix: 'BR1.P1',
        internalTags: [
          {
            key: 'a',
            name: 'Расход',
            valueType: 'int',
            default: 0,
            writers: [],
            storage: { kind: 'computed', formula: 'return 1' },
          },
        ],
      };
      const writes = [];

      const watch = await mockEditorWatch(context);
      await context.route('**/api/**', (route) => {
        if (route.request().url().endsWith('/ws-ticket'))
          return route.fulfill({ json: { ticket: 'fixture' } });
        const url = new URL(route.request().url()).pathname.replace(/\/$/, '');
        if (url.endsWith('/rust/templates')) return route.continue();
        if (url.endsWith('/scene') || url.endsWith('/scene/12')) return route.continue();
        if (url.endsWith('/settings')) {
          if (route.request().method() === 'PUT') {
            writes.push(route.request().postDataJSON());
            const fail = (status, code, data) =>
              route.fulfill({
                status,
                json: { status, type: 'urn:scada:problem:' + code, code, ...data },
              });
            if (writes.length === 1)
              return fail(400, 'validation_failed', {
                errors: [
                  {
                    field: 'document.internalTags[0].name',
                    message: 'Имя занято в компоненте «Бак»',
                  },
                  {
                    field: 'document.internalTags[0].storage.formula',
                    message: 'Проверьте формулу',
                  },
                ],
              });
            if (writes.length === 2)
              return fail(409, 'version_mismatch', { baseVersion: 7, currentVersion: 8 });
          }
          return route.fulfill({
            json: { document: doc, version: { versionNo: 7 + Math.max(0, writes.length - 1) } },
          });
        }
        const json = url.endsWith('/projects')
          ? { items: [project] }
          : url.endsWith('/branches')
            ? ['BR1.P1', 'BR1.P2']
            : url.endsWith('/me')
              ? { login: 'engineer', admin: true, templateLibrary: true }
              : [];
        return route.fulfill({ json });
      });

      await page.goto(origin + '/editor');
      const btn = (name) => page.getByRole('button', { name, exact: true });
      await btn('Настройки проекта').click();
      const dialog = page.getByRole('dialog', { name: 'Настройки проекта' }),
        save = dialog.getByRole('button', { name: 'Сохранить', exact: true }),
        history = btn('История настроек');
      const prefix = dialog.getByRole('combobox', { name: 'Префикс адресов' }),
        json = dialog.getByRole('textbox', { name: 'Остальные настройки JSON' });
      const original = await json.inputValue();
      assert.ok(!original.includes('addressPrefix'));
      assert.ok(await save.isDisabled());
      assert.ok(await history.isEnabled());
      const choose = async (name) => {
        await prefix.click();
        await page.getByRole('option', { name, exact: true }).click();
      };
      await choose('BR1.P2');
      await watch.version('projectSettings', 27, 8);
      await dialog.getByText(/ivanov, версия 8/).waitFor();
      await dialog.getByRole('button', { name: 'Перезагрузить' }).click();
      await page.getByRole('button', { name: 'Отмена', exact: true }).last().click();
      assert.equal(await json.inputValue(), original);
      assert.ok(await save.isEnabled());
      assert.ok(await history.isDisabled());
      await json.fill(JSON.stringify(doc));
      await save.click();
      await page.getByText('Удалите addressPrefix', { exact: false }).waitFor();
      assert.equal(writes.length, 0);
      await json.fill(original);
      await choose('BR1.P1');
      assert.ok(await save.isDisabled());
      await dialog.getByRole('tab', { name: 'Скрипты' }).click();
      const code = dialog.locator('.cm-content');
      async function edit(text) {
        await code.click();
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.insertText(text);
      }
      await edit('return (');
      await dialog
        .getByText(/Ошибка синтаксиса/)
        .first()
        .waitFor();
      await save.click();
      await btn('Вернуться к правке').click();
      assert.equal(writes.length, 0);
      await edit('return 42');
      await dialog.getByText('Локальная проверка не нашла замечаний.').waitFor();
      assert.ok(await history.isDisabled());
      await choose('BR1.P2');
      await save.click();
      await dialog.getByText('Проект · Формула · Расход: Проверьте формулу').waitFor();
      const tagName = dialog.getByRole('textbox', { name: 'Проект · Имя внутреннего тега' });
      assert.equal(await tagName.inputValue(), 'Расход');
      await dialog.getByText('Имя занято в компоненте «Бак»').waitFor();
      await tagName.fill('Расход_2');
      await save.click();
      assert.equal(writes[1].document.internalTags[0].name, 'Расход_2');
      await btn('Сравнить с версией 8').click();
      await dialog.getByLabel('Документ на сервере').waitFor();
      await dialog.getByRole('tab', { name: 'JSON' }).click();
      assert.equal(
        JSON.parse(await json.inputValue()).internalTags[0].storage.formula,
        'return 42',
      );
      await dialog.getByRole('tab', { name: 'Скрипты' }).click();
      await code.waitFor();

      await save.click();
      await btn('Сохранить поверх').click();
      await dialog.waitFor({ state: 'hidden' });
      assert.deepEqual(
        writes.map((w) => w.basedOnVersion),
        [7, 7, 8],
      );
      for (const w of writes) {
        assert.equal(w.document.addressPrefix, 'BR1.P2');
        assert.equal(w.document.internalTags[0].storage.formula, 'return 42');
      }
      await verifyEditorLayout(page);
      assert.equal(sceneWrites.length, 2);
      const expected = structuredClone(sceneWrites[0].document);
      expected.root.drawing[0].name = 'Импортированная фигура';
      assert.deepEqual(sceneWrites[1], {
        document: expected,
        basedOnVersion: 2,
        saveKind: 'manual',
      });
      assert.equal(template.group, 'Индикация');
      assert.equal(template.doc.name, 'Сигнал аварии');
      assert.equal(template.doc.root.drawing[0].props.x, 0);
      assert.equal(template.doc.root.frames[0].overrides[0].props.text, 'Авария');
      checkAppearance(savedRoot);
      assert.equal(savedRoot.children.length, 1);
      assert.equal(savedRoot.drawing[2].kind, 'group');
      assert.equal(savedRoot.drawing[1].parent, savedRoot.drawing[2].key);
      assert.ok(savedRoot.drawing[1].props.w > savedRoot.drawing[0].props.w);
      assert.equal(savedRoot.initialFrame, savedRoot.frames[0].key);
      assert.deepEqual(savedRoot.frames[0].overrides, [
        { shape: savedRoot.drawing[0].key, props: { text: 'Авария' } },
      ]);
      assert.notEqual(savedRoot.drawing[0].props.text, 'Авария');
      assert.deepEqual(savedRoot.properties[0].tag, { relative: 'ST' });
      assert.equal(savedRoot.properties[0].default, 3);
      const child = savedRoot.children[0].component;
      assert.deepEqual(savedRoot.monitorMenu, { width: 200, fontSize: 14, itemHeight: 32 });
      assert.deepEqual(child.monitorMenu, { width: 260 });
      assert.equal(child.frames[0].name, 'Пуск');
      assert.equal(child.initialFrame, undefined);
      assert.deepEqual(child.frames[0].overrides, []);
      assert.deepEqual(child.bindings[0].triggers, ['Режим']);
      assert.deepEqual(child.reactions[0].writes, ['Режим']);
      assert.equal(savedRoot.actions[0].script, 'self.Status = args.value;');
      assert.equal(savedRoot.actions[0].level, 4);
      assert.deepEqual(savedRoot.gestures.find((g) => g.on === 'doubleClick').run, {
        kind: 'menu',
      });
      assert.deepEqual(savedRoot.gestures.find((g) => g.on === 'click').run, {
        kind: 'action',
        action: savedRoot.actions[0].key,
        args: [{ name: 'value', value: 5 }],
      });
      const internal = savedRoot.children[0].component.internalTags[0];
      assert.deepEqual(internal.archive, { deadband: 0.5 });
      assert.deepEqual(internal.writers, [{ kind: 'scripts' }, { kind: 'operator', level: 4 }]);
      assert.ok(
        savedView?.w > 0 &&
          savedView.h > 0 &&
          Number.isFinite(savedView.x) &&
          Number.isFinite(savedView.y),
      );
      await watch.version('scene', 12, 2);
      await watch.version('scene', 12, 3);
      await page.getByText(/ivanov, версия 3/).waitFor();
      await page.getByText('Прямоугольник', { exact: true }).first().click();
      await page
        .locator('.konvajs-content')
        .first()
        .click({ position: { x: 390, y: 200 } });
      const modified = btn('Сохранить (есть изменения)');
      await modified.waitFor();
      assert.ok(await modified.isEnabled());
      await watch.deleted('scene', 12);
      await page.getByText('Документ удалён. Сохранение недоступно.').waitFor();
      assert.ok(await modified.isDisabled());
      await verifyTemplateGroups(page);
      assert.deepEqual(errors, []);
      console.log(
        'Rust: префикс, скрипт, проверка и сохранение поверх просмотренной версии и вёрстка редактора проверены.',
      );
    } finally {
      await context.close();
    }
  } finally {
    proc.kill();
    mock.close();
  }
}

async function verifyEditorLayout(page) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  await button('Новая схема').click();
  const modal = page.getByRole('dialog');
  await modal.getByRole('textbox').fill('Линия розлива');
  await modal.getByRole('button', { name: 'Создать' }).click();
  await page.getByRole('tab', { name: 'Палитра' }).click();
  await verifyComponentTags(page);
  await verifyComponentScripts(page);
  await verifyMonitorMenu(page);
  await verifyChildFrame(page);
  await page.getByText('Прямоугольник', { exact: true }).first().click();
  const stage = page.locator('.konvajs-content').first();
  await stage.click({ position: { x: 510, y: 300 } });
  await verifyActionEvent(page);
  await verifyFrames(page);
  await verifyConversion(page);
  await chooseFrame(page, 'Кадр корня', 'Базовый рисунок');
  await verifyGroup(page, stage);
  await verifyAppearance(page, stage);
  await chooseFrame(page, 'Кадр корня', 'Авария');
  await button('Вид монитора').click();
  await button('Вид монитора задан').click();
  await button('Вид монитора').click();
  const file = await exportSceneFile(page);
  await button('Сохранить (есть изменения)').click();
  await button('Сохранить — изменений нет').waitFor();
  await importSceneFile(page, file);
  await chooseFrame(page, 'Кадр корня', 'Базовый рисунок');
  await button('Сохранить — изменений нет').waitFor();

  await button('Вид монитора задан').waitFor();
  await button('Уменьшить').click();
  const header = page
    .getByRole('heading', { name: 'Редактор', exact: true })
    .locator('..')
    .locator('..');
  const panel = page.getByRole('complementary', { name: 'Свойства' }).locator('div').first();
  const overflow = (element) => element.scrollWidth - element.clientWidth;
  for (const width of [1024, 1200, 1211, 1280, 1440, 1640]) {
    await page.setViewportSize({ width, height: 820 });
    assert.equal(await header.evaluate(overflow), 0, 'Шапка при ширине ' + width);
    for (const name of ['Настройки проекта', 'Документ схемы']) {
      const action = button(name);
      await action.waitFor();
      assert.ok(
        await action.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          return document.elementFromPoint(rect.right - 6, rect.top + rect.height / 2) === el;
        }),
        name + ' при ширине ' + width,
      );
    }
    for (const name of ['Вид', 'Теги', 'События']) {
      await page.getByRole('tab', { name, exact: true }).click();
      assert.equal(
        await panel.evaluate(overflow),
        0,
        'Свойства — ' + name + ' при ширине ' + width,
      );
    }
  }
}
