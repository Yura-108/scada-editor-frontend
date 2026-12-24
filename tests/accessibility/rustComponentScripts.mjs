export async function verifyComponentScripts(page) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog');
  const field = (name) => dialog.getByRole('textbox', { name, exact: true });
  const close = () => dialog.getByRole('button', { name: 'Закрыть', exact: true }).last().click();
  async function code(text) {
    await dialog.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(text);
  }
  async function save(name) {
    await button('Применить к схеме').click();
    await dialog.getByText(name, { exact: true }).waitFor();
  }
  await button('Скрипты компонента · 0').click();
  await button('Добавить привязку').click();
  await field('Имя скрипта').fill('Индикация');
  await dialog.getByRole('textbox', { name: /Пути запуска/ }).fill('Режим');
  await code('return (');
  await dialog.getByText(/Ошибка синтаксиса/).waitFor();
  await code('const mode = self.Режим;');
  await save('Индикация');
  await button('Добавить реакцию').click();
  await field('Имя скрипта').fill('Сброс');
  await field('Путь запуска').fill('$parent.Status');
  await dialog.getByRole('textbox', { name: /Пути записи/ }).fill('Режим');
  await code('self.Режим = 0;');
  await save('Сброс');
  await close();
  await button('Скрипты корня схемы · 0').click();
  await button('Добавить действие').click();
  await field('Имя скрипта').fill('Установить');
  await field('Уровень оператора').fill('4');
  await dialog.getByLabel('Показывать в меню монитора').check();
  await button('Добавить аргумент').click();
  await field('Имя аргумента').fill('value');
  await field('Подпись').fill('Значение');
  await field('Минимум').fill('0');
  await field('Максимум').fill('10');
  await code('self.Status = args.value;');
  await save('Установить');
  await dialog.getByText('События компонента', { exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Двойной щелчок', exact: true }).click();
  await page.getByRole('option', { name: 'Открыть меню' }).click();
  await button('Применить событие').click();
  await dialog.getByText('События компонента', { exact: true }).click();
  await close();
}
export async function verifyActionEvent(page) {
  await page.getByRole('tab', { name: 'События', exact: true }).click();
  await page.getByRole('combobox', { name: 'Щелчок', exact: true }).click();
  await page.getByRole('option', { name: 'Вызвать действие' }).click();
  await page.getByLabel('Действие компонента', { exact: true }).first().click();
  await page.getByText('Установить', { exact: true }).last().click();
  await page.getByLabel('Задать Значение').check();
  await page.getByRole('textbox', { name: 'Значение', exact: true }).fill('5');
  await page.getByRole('button', { name: 'Применить событие', exact: true }).first().click();
  await page.getByText('Событие применено к компоненту').first().waitFor();
  await page.getByRole('tab', { name: 'Вид', exact: true }).click();
}
