export async function verifyConversion(page) {
  const panel = page.getByRole('complementary', { name: 'Свойства' });
  const button = (name) => panel.getByRole('button', { name, exact: true });
  await button('Создать компонент').click();
  await button('Создать компонент').waitFor({ state: 'hidden' });
  await button('Сохранить в палитру').click();
  const modal = page.getByRole('dialog', { name: 'Сохранить в палитру' });
  await modal.getByLabel('Имя шаблона').fill('Сигнал аварии');
  await modal.getByLabel('Группа').fill('Индикация');
  await modal.getByRole('button', { name: 'Создать шаблон' }).click();
  await page.getByText('Шаблон добавлен в палитру').first().waitFor();
  await button('Разобрать компонент').click();
  await button('Создать компонент').waitFor();
}
