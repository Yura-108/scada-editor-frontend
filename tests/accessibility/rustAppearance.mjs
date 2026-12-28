import assert from 'node:assert/strict';
async function verifyMenu(page, stage) {
  const menu = async (x, y, name) => {
    await stage.click({ position: { x, y }, button: 'right' });
    await page.getByRole('button', { name, exact: true }).last().click();
  };
  const polygon = (name) => menu(730, 330, name);
  await polygon('На задний план');
  await polygon('На передний план');
  await polygon('Копировать');
  await menu(430, 160, 'Вставить');
  await menu(770, 370, 'Удалить');
  await polygon('Переместить в группу');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Группа №1/ })
    .click();
  await page.getByRole('button', { name: 'Выйти из группы · Esc' }).waitFor();
  await stage.click({ position: { x: 730, y: 330 }, button: 'right' });
  await page.getByRole('button', { name: 'На передний план', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Выйти из группы · Esc' }).waitFor();
  await page.keyboard.press('Escape');
}
export async function verifyAppearance(page, stage) {
  const panel = page.getByRole('complementary', { name: 'Свойства' });
  const create = async (name, x, y) => {
    await page.getByText(name, { exact: true }).first().click();
    await stage.click({ position: { x, y } });
  };
  const field = async (name, value) => {
    const input = panel.getByLabel(name, { exact: true });
    await input.fill(String(value));
    await input.press('Tab');
  };
  const choose = async (name, value) => {
    await panel.getByRole('combobox', { name, exact: true }).click();
    await page.getByRole('option', { name: value, exact: true }).click();
  };
  await create('Линия', 705, 300);
  const contour = page.locator('[data-rust-contour="line"]');
  await contour.waitFor({ state: 'attached' });
  assert.doesNotMatch(await contour.innerHTML(), /NaN|Infinity/);
  assert.equal(await panel.getByLabel('Высота', { exact: true }).inputValue(), '0');
  await field('Ширина', 140);
  assert.equal(await panel.getByLabel('Ширина', { exact: true }).inputValue(), '140');
  if (process.env.SCADA_LINE_SCREENSHOT)
    await page.screenshot({ path: process.env.SCADA_LINE_SCREENSHOT, animations: 'disabled' });
  await page.getByRole('button', { name: 'Удалить (Delete)', exact: true }).click();
  await create('Многоугольник', 705, 300);
  const outline = page.locator('[data-rust-contour="polygon"] polygon');
  const transform = () => outline.locator('..').getAttribute('transform');
  await page
    .getByRole('button', { name: 'Отразить по вертикали (Shift + V)', exact: true })
    .click();
  assert.match(await transform(), /scale\(1 -1\)/);
  await stage.click({ position: { x: 730, y: 330 }, button: 'right' });
  await page.getByRole('button', { name: 'Отразить по горизонтали', exact: true }).click();
  assert.match(await transform(), /scale\(-1 -1\)/);
  await page.keyboard.press('Shift+h');
  assert.match(await transform(), /scale\(1 -1\)/);
  await field('Количество углов', 6);
  await choose('Стиль контура', 'Пунктир');
  const selected = page.locator('[data-rust-contour="polygon"] polygon');
  assert.equal((await selected.getAttribute('points')).split(' ').length, 12);
  await panel.getByRole('button', { name: 'Создать компонент', exact: true }).click();
  await page.locator('[data-rust-contour="group"] polygon').waitFor({ state: 'attached' });
  await verifyNavigation(page, stage, panel);
  await panel.getByRole('button', { name: 'Разобрать компонент', exact: true }).click();
  await verifyMenu(page, stage);
  await create('Таблица', 340, 420);
  await field('Строк', 5);
  await field('Строка', 2);
  await field('Вес ширины', 2);
  await choose('Источник ячейки', 'Status');
  await choose('Поле тега', 'Имя');
  await create('Тренды', 690, 420);
  await field('Окно, с', 900);
  await choose('Добавить перо', 'Status');
  await field('Коэффициент', 2);
}
async function verifyNavigation(page, stage, panel) {
  const button = (name) => panel.getByRole('button', { name, exact: true });
  const point = { position: { x: 730, y: 330 } };
  const outside = { position: { x: 430, y: 160 } };
  const enter = button('Войти в компонент');
  const exit = button('Выйти из компонента · Esc');
  await stage.click(outside);
  await stage.click(point);
  await enter.waitFor();
  const x = async () => Number(await panel.getByLabel('X', { exact: true }).inputValue());
  const before = await x();
  const rect = await stage.boundingBox();
  const drag = async (from, to) => {
    await page.mouse.move(rect.x + from, rect.y + point.position.y);
    await page.mouse.down();
    await page.mouse.move(rect.x + to, rect.y + point.position.y, { steps: 4 });
    await page.mouse.up();
    await enter.waitFor();
  };
  await drag(730, 690);
  assert.equal(await x(), before - 40);
  await drag(690, 730);
  assert.equal(await x(), before);
  await stage.dblclick(point);
  await exit.waitFor();
  await stage.click(point);
  await page.locator('[data-rust-contour="polygon"]').waitFor({ state: 'attached' });
  if (process.env.SCADA_NAV_SCREENSHOT)
    await page.screenshot({ path: process.env.SCADA_NAV_SCREENSHOT, animations: 'disabled' });
  await button('Создать компонент').click();
  await enter.waitFor();
  await stage.dblclick(point);
  await stage.click(point);
  await page.locator('[data-rust-contour="polygon"]').waitFor({ state: 'attached' });
  await page.keyboard.press('Escape');
  await enter.waitFor();
  await exit.waitFor();
  await button('Разобрать компонент').click();
  await button('Создать компонент').waitFor();
  await stage.click(outside);
  await exit.waitFor({ state: 'hidden' });
  await enter.waitFor();
}

export function checkAppearance(root) {
  const polygons = root.drawing.filter((s) => s.kind === 'polygon');
  assert.equal(polygons.length, 1);
  assert.equal(polygons[0].parent, root.drawing.find((s) => s.kind === 'group').key);
  assert.ok(polygons[0].props.zIndex > 0);
  const props = (kind) => root.drawing.find((s) => s.kind === kind).props;
  assert.equal(props('polygon').points.length, 12);
  assert.equal(props('polygon').sides, 6);
  assert.equal(props('polygon').flipY, true);
  assert.ok(!props('polygon').flipX);
  assert.equal(props('polygon').strokeDasharray, '6 4');
  assert.equal(props('table').rows, 5);
  assert.deepEqual(props('table').colWidths, [2, 1, 1]);
  assert.deepEqual(props('table').cells, [
    { row: 1, col: 0, source: { field: 'name', property: 'Status' } },
  ]);
  assert.equal(props('trend').trend.window, 900);
  assert.deepEqual(props('trend').trend.pens, [{ property: 'Status', k: 2 }]);
}
