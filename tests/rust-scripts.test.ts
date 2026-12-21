import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  scriptErrorLabel,
  api,
  readScripts,
  applyScriptChanges,
  type Kind,
} from '@/modules/editor/lib/rustScripts';
import { firstSyntaxError, checkRustScript } from '@/modules/editor/lib/rustScriptCheck';
import { SCRIPT_MAX_CHARS } from '@/shared/contracts/rust/constants';

const action = {
  name: 'Выбор',
  script: '',
  args: [{ name: 'v', valueType: 'int', min: 0, max: 10 }],
};
const component = {
  name: 'Узел',
  internalTags: [],
  actions: [action],
  reactions: [{ name: 'Реакция', script: '', writes: ['v.ST'] }],
  bindings: [{ name: 'Состояние', code: '' }],
  gestures: [
    { on: 'click', run: { kind: 'script', code: '' } },
    { on: 'doubleClick', run: { kind: 'menu' } },
  ],
  children: [],
};
const tags = [
  { name: 'Температура', storage: { kind: 'computed', formula: 'return 1' } },
  { name: 'Режим', storage: { kind: 'retained' } },
];
const doc = {
  v: 1,
  root: { ...component, internalTags: tags, children: [{ instance: { id: 5 } }, { component }] },
  params: [],
  unknown: 'тест',
};
const text = JSON.stringify(doc);
const { scripts } = readScripts(text);
const check = (kind: Kind, code: string) =>
  checkRustScript(scripts.find((s) => s.kind === kind)!, code);

it('изменяет только выбранные скрипты, сохраняя экземпляры и неизвестные поля', () => {
  expect(scripts.map((s) => s.kind)).toEqual([
    'formula',
    'action',
    'reaction',
    'binding',
    'click',
    'action',
    'reaction',
    'binding',
    'click',
  ]);
  const result = JSON.parse(
    applyScriptChanges(
      text,
      new Map([
        [0, 'return 2'],
        [5, 'log.info(2)'],
        [8, 'showMenu([])'],
      ]),
    ),
  );
  const expected = JSON.parse(text);
  expected.root.internalTags[0].storage.formula = 'return 2';
  expected.root.children[1].component.actions[0].script = 'log.info(2)';
  expected.root.children[1].component.gestures[0].run.code = 'showMenu([])';
  expect(result).toEqual(expected);
  expect(applyScriptChanges(text, new Map())).toBe(text);
});
it('находит вычисляемые теги настроек проекта', () => {
  expect(readScripts(JSON.stringify({ v: 1, internalTags: tags })).scripts).toHaveLength(1);
});
it.each(Object.keys(api) as Kind[])('подсказки %s совпадают с объявлениями Rust', (kind) => {
  const file = readFileSync('src/shared/contracts/rust/script-' + kind + '.d.ts', 'utf8');
  expect(api[kind]).toEqual(
    Array.from(file.matchAll(/^declare (?:const|function) (\w+)/gm), (m) => m[1]),
  );
});
it.each([
  ['action', 'const n = Number(args.v); self.ST = n; log.info(n)'],
  ['reaction', 'self.v.ST = data("t","key").value'],
  ['binding', 'if(self.ST) setState("Вкл")'],
  ['formula', 'return Math.max(0,project.limit - self.ST)'],
  ['click', 'runAction("Выбор",{v:2})'],
  ['click', 'showMenu([{label:String(self.ST),action:"Выбор",args:{v:self.ST}}])'],
  [
    'click',
    'const label=(n)=>n+1; const names={}; for(const [k,v] of Object.entries(names)){label(v)}',
  ],
  ['action', 'const console={log(){}};console.log("self")'],
  ['formula', ''],
] as const)('принимает %s %s', (kind, code) => expect(check(kind, code)).toEqual([]));
it.each([
  ['action', 'const s=self', 'начале пути'],
  ['action', 'args.v++', 'запрещена'],
  ['action', 'data("t")[0].v=1', 'чтения'],
  ['action', 'async function f(){}', 'Асинхронные'],
  ['action', 'runScript("Пуск")', 'Недоступное имя'],
  ['reaction', 'self.ST=1', 'writes'],
  ['formula', 'project.x=1', 'запрещена'],
  ['formula', 'return self[project.k]', 'заранее'],
  ['click', 'self.ST++', 'запрещена'],
  ['click', 'runAction(self.ST)', 'кавычках'],
  ['click', 'runAction("Запуск")', 'нет действия'],
  ['click', 'runAction("Выбор",{v:"1"})', 'тип аргумента'],
  ['click', 'runAction("Выбор",{v:11})', 'диапазона'],
  ['click', 'showMenu([] .map(x=>x))', 'массив'],
  ['binding', 'self.ST=1', 'запрещена'],
  ['binding', 'let x =', 'синтаксиса'],
] as const)('диагностирует %s %s', (kind, code, part) => {
  expect(check(kind, code)).toContainEqual(
    expect.objectContaining({ message: expect.stringContaining(part), warning: false }),
  );
});
it('показывает строку и предупреждение для неизвестного имени привязки', () => {
  expect(check('binding', '// data\n data("x")')).toEqual([
    { line: 2, message: 'Недоступное имя «data»', warning: true },
  ]);
  expect(check('formula', 'return 2;\n if (')[0].line).toBe(2);
});
it('считает символы Unicode и запрещает нулевой символ', () => {
  expect(check('formula', '//' + '🟦'.repeat(SCRIPT_MAX_CHARS - 2))).toEqual([]);
  expect(check('formula', ' '.repeat(SCRIPT_MAX_CHARS + 1))).toHaveLength(1);
  expect(check('action', '//\0')).toHaveLength(1);
});
it('объединяет предупреждения только на одной строке', () => {
  expect(check('binding', 'BLINK + BLINK;\nBLINK')).toHaveLength(2);
});
it.each([
  "typeof BLINK !== 'undefined' && BLINK",
  "if (typeof BLINK != 'undefined') setState(BLINK)",
  "typeof BLINK === 'undefined' ? 0 : BLINK",
])('учитывает проверку имени %s', (code) => expect(check('binding', code)).toEqual([]));
it.each([
  "typeof BLINK !== 'undefined' || BLINK",
  "if(typeof BLINK !== 'undefined'){} BLINK",
  "typeof OTHER !== 'undefined' && BLINK",
  "typeof BLINK !== 'undefined' && (BLINK=1)",
])('сохраняет замечание %s', (code) => expect(check('binding', code)).toHaveLength(1));
it('проверяет перед отправкой весь документ с правками', () => {
  expect(
    firstSyntaxError(readScripts(applyScriptChanges(text, new Map([[7, 'BLINK']]))).scripts),
  ).toBeUndefined();
  expect(
    firstSyntaxError(
      readScripts(applyScriptChanges(text, new Map([[7, '// ok\nlet a = ;']]))).scripts,
    ),
  ).toBe(scripts[7].label + ', строка 2');
});
it('показывает подпись вложенной привязки и сохраняет причину', () => {
  for (const part of ['', '.component'])
    expect(
      scriptErrorLabel(
        'document.root.children[1]' + part + '.bindings[0].code: строка 4: ошибка',
        scripts,
      ),
    ).toBe('Узел / Узел · Привязка · Состояние: строка 4: ошибка');
  expect(scriptErrorLabel('document.root.name: ошибка', scripts)).toBe(
    'document.root.name: ошибка',
  );
});

it.each(['binding', 'click'] as const)('различает статические и вычисляемые пути в %s', (kind) => {
  for (const code of [
    "self['V11'].ST",
    "self.$parent['V11'].ST",
    'self[project.key].ST',
    'project[project.key].ST',
    'self.$quality(project.key)',
    'self[0]',
  ]) {
    expect(check(kind, '// путь\n' + code)).toEqual([
      expect.objectContaining({ line: 2, warning: kind === 'binding' }),
    ]);
  }
  for (const code of [
    'self.V11.ST',
    "self.$quality('V11.ST')",
    "project['CIP.V101'].ST",
    'const a = [1]; a[0]',
    'function f(self,project){return self[project.k]+project[self.x]+self.$quality(self.x)}',
  ]) {
    expect(check(kind, code)).toEqual([]);
  }
});
it.each(['action', 'reaction', 'formula'] as const)(
  'принимает постоянные строковые ключи на сервере в %s',
  (kind) => {
    expect(check(kind, "return self['V11'].ST + project['CIP.V101'].ST")).toEqual([]);
    for (const code of ['self[project.k]', 'project[self.k]', 'self.$quality(project.k)']) {
      expect(check(kind, code)).toHaveLength(kind === 'formula' ? 1 : 0);
    }
  },
);
it('сверяет строковый путь записи с writes реакции', () => {
  expect(check('reaction', "self['v'].ST=1")).toEqual([]);
  expect(check('reaction', "self['other'].ST=1")[0].message).toContain('writes');
});
