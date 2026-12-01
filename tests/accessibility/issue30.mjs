import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { checkContrast } from './contrast.mjs';
import { mockWorkspace } from './fixtures.mjs';

const importedRoot = 'Площадка 1.test-catalog';
const catalog = 'BN1.Очень-длинное-название-базы-каналов';
const tag = catalog + '.Насос.Группа.Параметры.Уставка';
const secondTag = 'BN2.Другая-база.Двигатель.Ток';
const task = {
  id: 1,
  name: 'Регулятор',
  enabled: true,
  period_ms: 1000,
  stale_after_ms: 5000,
  run_on_stale: false,
  script: '',
  writes_variables: [],
  inputs: [{ alias: 'input', tag, value_type: 'float' }],
  outputs: [{ alias: 'output', tag: secondTag, value_type: 'float' }],
};
const automation = { project_id: 27, version: 29, tasks: [task], variables: [], watchdog: null };
const version = (version_no) => ({
  version_no,
  kind: 'MANUAL',
  user_name: 'fixture-operator',
  created_at: '2026-11-20T12:00:00',
});

async function mockIssue(context, origin) {
  await mockWorkspace(context, origin, {
    restoreProject: false,
    login: 'operator-with-a-very-long-login-for-the-navigation-test',
  });
  let data = { project_id: 27, version: 11, tables: [] };
  let applyCalls = 0;
  const roots = [];
  const versionReads = [];
  await context.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/\/$/, '');
    if (path === '/api/device/import') {
      assert.equal(route.request().method(), 'POST');
      const form = route.request().postDataBuffer()?.toString();
      assert.ok(form?.includes('filename="test-catalog.cdbx"'));
      assert.ok(form?.includes('name="project"\r\n\r\ntest-catalog'));
      return route.fulfill({
        json: {
          root: importedRoot,
          channels: 1,
          nodes: 1,
          merged: [],
          guessedType: [],
          skipped: [],
        },
      });
    }
    if (path === '/api/device/fullHierarchy') {
      const root = url.searchParams.get('project');
      if (root === importedRoot) {
        return route.fulfill({ json: { nodes: [{ key: importedRoot + '.Канал' }], params: [] } });
      }
      roots.push(root);
      return route.fulfill({
        json: { nodes: [{ key: root === catalog ? tag : secondTag }], params: [] },
      });
    }
    if (path === '/api/editor/automation/27') return route.fulfill({ json: automation });
    if (path === '/api/editor/data/27') {
      if (route.request().method() === 'PUT')
        data = { ...data, ...route.request().postDataJSON(), version: 12 };
      return route.fulfill({ json: data });
    }
    if (path === '/api/automation/projects/27/data/reload') {
      applyCalls += 1;
      return route.fulfill(
        applyCalls === 1
          ? { status: 500, json: { message: 'runtime service is unreachable' } }
          : { status: 202, json: {} },
      );
    }
    const history = path.match(
      /^\/api\/editor\/history\/(automation|data)\/27\/versions(?:\/(\d+))?$/,
    );
    if (!history) return route.fallback();
    const [, doc, no] = history;
    if (no === undefined) {
      return route.fulfill({
        json: doc === 'automation' ? [version(29), version(28)] : [version(12), version(11)],
      });
    }
    versionReads.push(path);
    return route.fulfill({
      json:
        doc === 'automation'
          ? no === '29'
            ? automation
            : { ...automation, version: 28, tasks: [] }
          : no === '12'
            ? data
            : { ...data, version: 11, tables: [] },
    });
  });
  return { roots, versionReads };
}

async function capture(page, name) {
  const dir = process.env.SCADA_ISSUE30_SCREENSHOTS;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' });
}

async function verifyCatalogImport(page, origin) {
  await page.goto(origin + '/channels');
  await page.getByText('База каналов не загружена', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Импорт .cdbx', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Выберите файл .cdbx' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'test-catalog.cdbx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('fixture'),
  });
  await page.getByRole('button', { name: 'Импортировать', exact: true }).click();
  const report = page.getByRole('dialog', { name: 'Импорт завершён' });
  await report.getByText(importedRoot, { exact: true }).waitFor();
}

export async function verifyIssue30(browser, origin) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    colorScheme: 'light',
  });
  try {
    const { roots, versionReads } = await mockIssue(context, origin);
    const page = await context.newPage();
    await page.goto(origin + '/automation');
    const nav = page.getByRole('navigation', { name: 'Разделы' });
    await nav
      .getByRole('link', { name: 'Изменения базы каналов' })
      .getByText('Изменения базы каналов')
      .waitFor();
    await nav
      .getByRole('link', { name: 'Действия операторов' })
      .getByText('Действия операторов')
      .waitFor();
    const labelsFit = await nav
      .locator('a > span')
      .evaluateAll(
        (labels) =>
          labels.length >= 7 &&
          labels.every(
            (label) =>
              label.getBoundingClientRect().width > 0 &&
              label.scrollWidth <= label.clientWidth &&
              label.scrollHeight <= label.clientHeight &&
              label.getBoundingClientRect().left >=
                label.closest('nav').getBoundingClientRect().left &&
              label.getBoundingClientRect().right <=
                label.closest('nav').getBoundingClientRect().right,
          ),
      );
    assert.ok(labelsFit, 'Все подписи меню помещаются на 1280 px');

    await checkContrast(
      page.getByText('Задачи — автоматика без оператора', { exact: true }),
      'Светлая тема: заголовок вводной справки',
    );
    await page.getByRole('button', { name: 'Свернуть справку' }).click();
    const input = page.getByRole('textbox', { name: 'Входы 1 путь тега' });
    await input.waitFor();
    assert.equal(await input.getAttribute('title'), tag);
    const textPreview = input.locator('..').locator('span[dir=rtl]');
    await textPreview.waitFor();
    assert.ok(
      await textPreview.evaluate((node) => node.clientWidth >= 48),
      'Хвосту тега хватает места',
    );
    assert.equal(await textPreview.evaluate((node) => getComputedStyle(node).direction), 'rtl');
    await input.focus();
    await textPreview.waitFor({ state: 'hidden' });
    assert.equal(await input.inputValue(), tag);

    const openTree = page.getByRole('button', { name: 'Показать панель «Дерево тегов»' });
    if (await openTree.isVisible()) await openTree.click();
    const search = page.getByRole('textbox', { name: 'Поиск по пути тега' });
    await search.fill('Уставка');
    await page.getByText('Уставка', { exact: true }).click();
    assert.deepEqual([...new Set(roots)].sort(), [catalog, 'BN2.Другая-база'].sort());
    await page
      .getByRole('button', { name: 'Подставить тег из дерева' })
      .first()
      .isEnabled()
      .then((enabled) => assert.ok(enabled));
    await capture(page, 'automation-tags');

    await page.reload();
    await input.waitFor();
    assert.equal(await page.getByRole('button', { name: 'Свернуть справку' }).count(), 0);
    await page.getByRole('tab', { name: 'История', exact: true }).click();
    await page.getByText('Добавлена задача «Регулятор»', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Подробнее', exact: true }).first().click();
    await page.getByText('Изменения относительно v28', { exact: true }).waitFor();
    assert.equal(
      versionReads.filter((url) => url.endsWith('/automation/27/versions/29')).length,
      1,
    );

    await page.goto(origin + '/data');
    await page.getByText('Таблицы v11', { exact: true }).waitFor();
    await page.getByRole('tab', { name: 'Переменные', exact: true }).click();
    await page.getByText('Автоматизация v29', { exact: true }).waitFor();
    await page.getByRole('tab', { name: 'Таблицы', exact: true }).click();
    await page.getByRole('button', { name: 'Таблица', exact: true }).click();
    await page.getByRole('button', { name: 'Сохранить', exact: true }).first().click();
    const pending = page.getByText('Не применено', { exact: true });
    await pending.waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    for (const width of [800, 900]) {
      await page.setViewportSize({ width, height: 800 });
      const remainingSpace = await page
        .getByRole('tab', { name: 'История таблиц', exact: true })
        .evaluate(
          (tab) =>
            tab.closest('[class*="overflow-x-auto"]').getBoundingClientRect().right -
            tab.getBoundingClientRect().right,
        );
      assert.ok(
        remainingSpace >= 0,
        `Вкладки данных видны при ${width} px. Остаток ширины: ${remainingSpace}`,
      );
    }
    await capture(page, 'data-awaiting-apply');
    await page.reload();
    await pending.waitFor();
    const apply = page.getByRole('button', { name: 'Применить данные', exact: true });
    await apply.click();
    await page
      .getByText('Не удалось применить данные. Повторите попытку.', { exact: true })
      .waitFor();
    await pending.waitFor();
    await apply.click();
    await pending.waitFor({ state: 'hidden' });
    await page.getByRole('tab', { name: 'История таблиц', exact: true }).click();
    await page.getByText('Добавлена таблица «table_1»', { exact: true }).waitFor();
    await capture(page, 'data-history');
    await verifyCatalogImport(page, origin);
    console.log(
      'Issue #30: подписи 1280 px, выбор проекта, дерево тегов, справка, применение, история и отправка .cdbx проверены.',
    );
  } finally {
    await context.close();
  }
}
