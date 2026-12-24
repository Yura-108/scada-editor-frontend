import assert from 'node:assert/strict';

export async function verifyTemplateGroups(page) {
  const items = [
    { id: 1, name: 'Клапан', group: 'Арматура', versionNo: 3 },
    { id: 2, name: 'Задвижка', group: 'Арматура', versionNo: 1 },
    { id: 3, name: 'Насос', group: 'Насосы', versionNo: 2 },
    { id: 4, name: 'Счётчик', versionNo: 1 },
  ];
  const moves = [];
  let created,
    missing = false;
  await page.route('**/api/editor/rust/templates**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/group')) {
      const body = request.postDataJSON();
      if (missing) {
        items.splice(
          items.findIndex((i) => i.id === 4),
          1,
        );
        return route.fulfill({ status: 404, json: {} });
      }
      moves.push(body);
      for (const item of items) if (body.templates.includes(item.id)) item.group = body.group;
      return route.fulfill({ status: 204 });
    }
    if (request.method() === 'POST') {
      created = request.postDataJSON();
      items.push({ id: 5, name: created.name, versionNo: 1, group: url.searchParams.get('group') });
      return route.fulfill({
        status: 201,
        headers: { Location: '/api/editor/rust/templates/5' },
        json: {},
      });
    }
    if (url.pathname.endsWith('/5'))
      return route.fulfill({ json: { document: created, version: { versionNo: 1 } } });
    if (url.pathname.endsWith('/versions'))
      return route.fulfill({
        json: { items: [{ versionNo: 1, author: 'engineer', createdAt: '2026-01-02T10:00:00Z' }] },
      });
    return route.fulfill({ json: { items } });
  });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const mark = (name) => page.getByLabel('Выбрать «' + name + '» для переноса', { exact: true });
  const group = page.getByLabel('Группа', { exact: true });
  const search = page.getByRole('searchbox', { name: 'Поиск шаблонов' });
  const library = page.getByRole('dialog', { name: 'Библиотека шаблонов' });
  await button('Библиотека шаблонов').click();
  await button('Арматура 2').click();
  assert.equal(await mark('Клапан').count(), 0);
  await search.fill('КЛАП');
  await mark('Клапан').check();
  await button('Переименовать группу «Арматура»').click();
  await group.fill('Затворы');
  await button('Переименовать').click();
  await button('Затворы 1').waitFor();
  await search.clear();
  await button('Затворы 2').waitFor();
  assert.deepEqual(moves[0], { templates: [1, 2], group: 'Затворы' });
  await mark('Клапан').check();
  await mark('Задвижка').check();
  await button('Перенести (2)').click();
  assert.ok(await button('Перенести').isDisabled());
  await group.fill('Контуры');
  await button('Перенести').click();
  await button('Контуры 2').waitFor();
  await mark('Задвижка').check();
  await button('Перенести (1)').click();
  await page.getByRole('checkbox', { name: 'Убрать из групп' }).check();
  await button('Убрать из групп').click();
  await button('Без группы 2').waitFor();
  assert.deepEqual(moves[2], { templates: [2] });
  await button('Новый шаблон').click();
  const editor = page.getByRole('textbox', { name: 'Документ шаблона JSON' });
  const document = JSON.parse(await editor.inputValue());
  document.name = 'Регулятор';
  await editor.fill(JSON.stringify(document));
  await group.fill(' Контуры');
  assert.ok(await button('Сохранить').isDisabled());
  await group.fill('Контуры');
  await button('Сохранить').click();
  await library.getByRole('heading', { name: 'Регулятор' }).waitFor();
  assert.equal(items.at(-1).group, 'Контуры');
  assert.equal(created.group, undefined);
  missing = true;
  await mark('Счётчик').check();
  await button('Перенести (1)').click();
  await group.fill('Контуры');
  await button('Перенести').click();
  await button('Без группы 1').waitFor();
  assert.equal(await mark('Счётчик').count(), 0);
  await library.getByText('Закрыть', { exact: true }).click();
  await button('Шаблоны').click();
  await button('Контуры 2').waitFor();
  await search.fill('клапан');
  await button('Клапан № 3').click();
  assert.equal(await page.getByRole('spinbutton', { name: 'Версия (до 3)' }).inputValue(), '3');
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ json: { login: 'viewer', admin: false, templateLibrary: false } }),
  );
  await page.reload();
  await button('Библиотека шаблонов').click();
  await button('Контуры 2').waitFor();
  assert.equal(await library.getByRole('checkbox').count(), 0);
  assert.equal(
    await library.getByRole('button', { name: /Переименовать группу|Новый шаблон$/ }).count(),
    0,
  );
  console.log('Rust: группы в библиотеке и палитре, права и обновление после 404 проверены.');
}
