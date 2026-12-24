import assert from 'node:assert/strict';
export async function chooseFrame(page, label, name) {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name, exact: true }).click();
}
export async function verifyChildFrame(page) {
  await page.getByRole('button', { name: 'Кадры компонента · 0', exact: true }).click();
  await page.getByRole('textbox', { name: 'Имя кадра' }).fill('Пуск');
  await page.getByRole('button', { name: 'Добавить кадр', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Закрыть', exact: true })
    .last()
    .click();
  await chooseFrame(page, 'Кадр компонента', 'Базовый рисунок');
  await chooseFrame(page, 'Кадр компонента', 'Пуск');
}
export async function verifyFrames(page) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  await button('Кадры корня схемы · 0').click();
  const field = page.getByRole('textbox', { name: 'Имя кадра' });
  await field.fill('Стоп');
  await button('Добавить кадр').click();
  await button('Переименовать').click();
  await field.fill('Авария');
  await button('Применить').click();
  await chooseFrame(page, 'Начальный кадр', 'Авария');
  const close = () =>
    page.getByRole('dialog').getByRole('button', { name: 'Закрыть', exact: true }).last().click();
  await close();
  const caption = page.getByRole('textbox', { name: 'Надпись', exact: true });
  const base = await caption.inputValue();
  await caption.fill('Авария');
  await caption.press('Tab');
  await chooseFrame(page, 'Кадр корня', 'Базовый рисунок');
  assert.equal(await caption.inputValue(), base);
  await chooseFrame(page, 'Кадр корня', 'Авария');
  assert.equal(await caption.inputValue(), 'Авария');
}
