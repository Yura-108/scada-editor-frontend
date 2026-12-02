import assert from 'node:assert/strict';
import { checkContrast } from './contrast.mjs';
import { mockWorkspace } from './fixtures.mjs';

const SCRIPT_LABEL = 'Скрипт (JavaScript)';
const task = {
  id: 41,
  name: 'Проверка скрипта',
  enabled: false,
  period_ms: 1000,
  timeout_ms: null,
  stale_after_ms: 5000,
  run_on_stale: false,
  script: Array.from({ length: 60 }, (_, i) => `// Загруженный скрипт ${i + 1}`).join('\n'),
  writes_variables: [],
  inputs: [],
  outputs: [],
};
const automation = { project_id: 27, version: 3, tasks: [task], variables: [], watchdog: null };
const statuses = [
  {
    projectId: 27,
    taskId: task.id,
    name: task.name,
    state: 'DISABLED',
    lastRunAtMs: null,
    lastDurationMs: null,
    lastError: null,
    errorCount: 0,
    ownerInstance: null,
  },
];

async function mockScriptTask(context) {
  await context.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/\/$/, '');
    if (path === '/api/editor/automation/27') return route.fulfill({ json: automation });
    if (path === '/api/automation/projects/27/tasks') return route.fulfill({ json: statuses });
    return route.fallback();
  });
}

/**
 * Регрессия по доступности «Автоматизации»: выбранный проект с загруженным скриптом,
 * контраст выключенной задачи, подпись и клавиатурный вход в область скрипта.
 */
export async function verifyAutomationAccessibility(browser, origin, inspect) {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
    colorScheme: 'light',
  });
  try {
    await mockWorkspace(context, origin);
    await mockScriptTask(context);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(origin + '/automation');
    const project = page.getByRole('combobox', { name: 'Проект', exact: true });
    await project.waitFor();
    await page.getByText(task.name, { exact: true }).waitFor();
    assert.match((await project.textContent()) ?? '', /Тестовый проект/);

    const disabled = page.getByText('Выключена', { exact: true });
    await disabled.waitFor();
    await checkContrast(disabled, 'Светлая тема: «Автоматизация», статус «Выключена»');

    const script = page.getByRole('textbox', { name: SCRIPT_LABEL, exact: true });
    await script.waitFor();
    assert.ok(
      await script.evaluate((element) => element.classList.contains('cm-content')),
      'Подпись скрипта должна быть на узле textbox CodeMirror (.cm-content)',
    );
    assert.equal(await script.getAttribute('aria-multiline'), 'true');
    assert.match((await script.textContent()) ?? '', /Загруженный скрипт/);

    // Встаём на предыдущий элемент порядка Tab и входим в скрипт настоящим Tab.
    assert.ok(
      await script.evaluate((element) => {
        const root = element.closest('fieldset');
        if (!root) return false;
        const focusable = [
          ...root.querySelectorAll(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]',
          ),
        ].filter((node) => node.getClientRects().length > 0);
        const index = focusable.indexOf(element);
        if (index <= 0) return false;
        focusable[index - 1].focus();
        return document.activeElement === focusable[index - 1];
      }),
      'Перед областью скрипта должен быть элемент порядка Tab',
    );
    await page.keyboard.press('Tab');
    await page.waitForFunction(
      (label) => document.activeElement?.getAttribute('aria-label') === label,
      SCRIPT_LABEL,
    );

    const focus = await script.evaluate((element) => {
      const wrapper = element.closest('.cm-theme-dark')?.parentElement;
      return {
        within: wrapper?.matches(':focus-within') ?? false,
        shadow: wrapper ? getComputedStyle(wrapper).boxShadow : 'none',
      };
    });
    assert.ok(focus.within, 'Область скрипта должна показывать фокус');
    assert.notEqual(focus.shadow, 'none', 'У области скрипта должно быть видимое кольцо фокуса');

    assert.deepEqual(await inspect(page, 'Светлая тема: автоматизация с открытым проектом'), []);
    const scroller = page.locator('.cm-scroller');
    assert.ok(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight));
    await page.keyboard.press('PageDown');
    await page.waitForFunction(() => document.querySelector('.cm-scroller')?.scrollTop > 0);

    // Ввод остаётся в редакторе, а Tab переводит фокус дальше.
    await page.keyboard.type('// a11y');
    assert.ok(
      await script.evaluate((element) => element.textContent?.includes('// a11y')),
      'Текст должен вводиться в область скрипта',
    );
    const line = script.locator('.cm-activeLine');
    const beforeIndent = await line.textContent();
    await page.keyboard.press('Control+BracketRight');
    const afterIndent = await line.textContent();
    assert.ok(afterIndent.length > beforeIndent.length, 'Ctrl+] должен увеличить отступ');
    await page.keyboard.press('Control+BracketLeft');
    assert.equal(await line.textContent(), beforeIndent, 'Ctrl+[ должен вернуть исходный отступ');

    await page.keyboard.press('Tab');
    assert.equal(
      await script.evaluate((element) => document.activeElement === element),
      false,
      'Tab должен переводить фокус из области скрипта дальше',
    );

    assert.deepEqual(errors, [], 'Ошибки браузера в сценарии «Автоматизации»');
    console.log('Автоматизация: проверены статус «Выключена», подпись, фокус и прокрутка скрипта.');
  } finally {
    await context.close();
  }
}
