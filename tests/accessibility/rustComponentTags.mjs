export async function verifyComponentTags(page) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog');
  const field = (name) => dialog.getByRole('textbox', { name, exact: true });
  const close = () => dialog.getByRole('button', { name: 'Закрыть', exact: true }).last().click();
  await button('Теги корня схемы · 0').click();
  await button('Добавить свойство').click();
  await field('Имя тега').fill('Status');
  await field('Относительный путь').fill('ST');
  await field('Подпись оператора').fill('Состояние насоса');
  await dialog.getByLabel('Задать начальное значение').check();
  await field('Начальное значение').fill('3');
  await button('Применить к схеме').click();
  await dialog.getByText('Status', { exact: true }).waitFor();
  await button('Добавить свойство').click();
  await field('Имя тега').fill('Status');
  await field('Относительный путь').fill('TEST');
  await button('Применить к схеме').click();
  await dialog.getByText(/Имя уже занято/).waitFor();
  await field('Имя тега').fill('Temporary');
  await button('Применить к схеме').click();
  await button('Выше Temporary').click();
  await dialog.getByRole('button', { name: 'Изменить', exact: true }).first().click();
  if ((await field('Имя тега').inputValue()) !== 'Temporary') throw Error('reorder');
  await field('Имя тега').fill('Temp');
  await button('Применить к схеме').click();
  await dialog.getByText('Temp', { exact: true }).waitFor();
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).first().click();
  await page.getByRole('button', { name: 'Удалить', exact: true }).last().click();
  await dialog.getByText('Temp', { exact: true }).waitFor({ state: 'hidden' });
  await dialog.getByText('Status', { exact: true }).waitFor();
  await close();
  await button('Компонент').click();
  await page
    .locator('.konvajs-content')
    .first()
    .click({ position: { x: 810, y: 370 } });
  await button('Теги компонента · 0').click();
  await button('Добавить внутренний тег').click();
  await field('Имя тега').fill('Режим');
  await field('Описание').fill('Режим работы насоса');
  await dialog.getByLabel('Оператор', { exact: true }).check();
  await field('Уровень оператора').fill('4');
  await dialog.getByLabel('Записывать в архив').check();
  await field('Зона нечувствительности').fill('0.5');
  await button('Применить к схеме').click();
  await dialog.getByText('Режим', { exact: true }).waitFor();
  await close();
}
