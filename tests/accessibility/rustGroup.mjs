import assert from 'node:assert/strict';
export async function verifyGroup(page, stage) {
  const panel = page.getByRole('complementary', { name: 'Свойства' });
  const button = (name) => panel.getByRole('button', { name, exact: true });
  const enter = button('Войти в группу');
  const exit = button('Выйти из группы · Esc');
  const field = (name) => panel.getByLabel(name, { exact: true });
  await page.getByText('Прямоугольник', { exact: true }).first().click();
  await stage.click({ position: { x: 310, y: 300 } });
  await page.keyboard.press('Control+a');
  await page.getByText('Выбрано фигур — 2').waitFor();
  await page.keyboard.press('Control+g');
  await enter.waitFor();
  const position = { x: 355, y: 330 };
  await stage.dblclick({ position });
  await exit.waitFor();
  await stage.click({ position });
  const x = Number(await field('X').inputValue());
  const w = Number(await field('Ширина').inputValue());
  const drag = async (p, dx, dy) => {
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + dx, p.y + dy, { steps: 5 });
    await page.mouse.up();
  };
  const origin = await stage.boundingBox();
  await drag({ x: origin.x + position.x, y: origin.y + position.y }, 40, 0);
  assert.ok(Number(await field('X').inputValue()) > x);
  const handle = await page
    .locator('svg g > rect[width="10"][height="10"].fill-card')
    .boundingBox();
  await drag({ x: handle.x + 5, y: handle.y + 5 }, 20, 0);
  assert.ok(Number(await field('Ширина').inputValue()) > w);
  await page.keyboard.press('Control+a');
  await page.getByText('Выбрано фигур — 2').waitFor();
  await page.keyboard.press('Escape');
  await exit.waitFor({ state: 'hidden' });
  await enter.waitFor();
}
