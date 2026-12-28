import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const button = (page, name) => page.getByRole('button', { name, exact: true });
export async function exportSceneFile(page) {
  const wait = page.waitForEvent('download');
  await button(page, 'Экспорт в файл').click();
  const download = await wait;
  assert.equal(download.suggestedFilename(), 'Линия розлива.json');
  const doc = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(doc.name, 'Линия розлива');
  assert.ok(doc.canvas.monitorView);
  assert.ok(doc.root.drawing.some((s) => s.props.flipY));
  assert.equal(doc.root.actions[0].script, 'self.Status = args.value;');
  assert.ok(!('basedOnVersion' in doc));
  await button(page, 'Импорт схемы из файла').click();
  await page.getByText(/сохраните изменения на холсте перед импортом/).waitFor();
  await button(page, 'Отмена').click();
  return doc;
}
export async function importSceneFile(page, doc) {
  const open = button(page, 'Импорт схемы из файла');
  const dialog = page.getByRole('dialog', { name: 'Импорт схемы из файла' });
  const replace = button(dialog, 'Заменить и сохранить');
  const upload = async (text) =>
    dialog.locator('input[type=file]').setInputFiles({
      name: 'source.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
  await open.click();
  await upload('{');
  await dialog.getByText(/Не удалось прочитать JSON/).waitFor();
  assert.ok(await replace.isDisabled());
  doc.root.drawing[0].name = 'Импортированная фигура';
  const text = JSON.stringify({ ...doc, name: 'Резервная копия' });
  await upload(text);
  await dialog.getByText('Резервная копия', { exact: true }).waitFor();
  await button(dialog, 'Отмена').click();
  await open.click();
  await upload(text);
  await dialog.getByText('Резервная копия', { exact: true }).waitFor();
  await replace.click();
  await dialog.waitFor({ state: 'hidden' });
}
