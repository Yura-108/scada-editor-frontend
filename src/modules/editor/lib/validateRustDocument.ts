import { rustNameError } from '@/shared/lib/rustNameError';
// Проверяем ограничения редактора, полную проверку схемы оставляем шлюзу.
function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}
function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function checkName(value: unknown, path: string) {
  const error = typeof value === 'string' && rustNameError(value);
  if (error) throw new Error(path + ' — ' + error);
}

// Обходим только поля модели. JSON-значения тегов и исходный код могут содержать произвольные ключи.
function checkNames(value: unknown, path: string) {
  const item = fields(value);
  for (const key of ['name', 'label', 'param', 'addressPrefix', 'trigger', 'scene'])
    checkName(item[key], path + '.' + key);
  for (const key of ['values', 'writes', 'triggers']) {
    list(item[key]).forEach((name, i) => checkName(name, path + '.' + key + '[' + i + ']'));
  }
  for (const key of ['device', 'tag']) {
    const address = fields(item[key]);
    checkName(address.absolute, path + '.' + key + '.absolute');
    checkName(address.relative, path + '.' + key + '.relative');
  }
  for (const key of [
    'params',
    'properties',
    'links',
    'actions',
    'reactions',
    'bindings',
    'frames',
    'args',
  ]) {
    list(item[key]).forEach((child, i) => checkNames(child, path + '.' + key + '[' + i + ']'));
  }
}

function checkVariant(value: unknown, path: string) {
  if (value === null) throw new Error(path + ' — укажите объект вместо null.');
  for (const [key, field] of Object.entries(fields(value))) {
    if (field === null)
      throw new Error(
        path + '.' + key + ' — null недопустим. Задайте значение или удалите необязательное поле.',
      );
  }
}

function checkTags(tags: unknown, path: string) {
  list(tags).forEach((tag, i) => {
    const prefix = path + '.internalTags[' + i + ']';
    checkNames(tag, prefix);
    checkVariant(fields(tag).storage, prefix + '.storage');
    list(fields(tag).writers).forEach((writer, j) =>
      checkVariant(writer, prefix + '.writers[' + j + ']'),
    );
  });
}

function checkShape(shape: unknown, path: string) {
  checkName(fields(shape).name, path + '.name');
  const props = fields(fields(shape).props);
  checkName(props.source, path + '.props.source');
  list(props.cells).forEach((cell, i) =>
    checkName(
      fields(fields(cell).source).property,
      path + '.props.cells[' + i + '].source.property',
    ),
  );
  list(fields(props.trend).pens).forEach((pen, i) =>
    checkName(fields(pen).property, path + '.props.trend.pens[' + i + '].property'),
  );
  const src = props.src;
  if (src === undefined) return;
  if (typeof src === 'string' && src.length <= 2_000_000) {
    if (/^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(src)) return;
    if (
      src.startsWith('/images/') &&
      !/[\\%?#;\s\p{Cc}\p{Cf}]/u.test(src) &&
      src
        .slice(8)
        .split('/')
        .every((part) => part && part !== '.' && part !== '..')
    )
      return;
  }
  throw new Error(
    path +
      '.props.src — укажите путь внутри /images/ без переходов и параметров или изображение data:image в base64 (до 2 млн символов).',
  );
}

function checkComponent(value: unknown, path: string) {
  const c = fields(value);
  checkNames(c, path);
  checkTags(c.internalTags, path);
  list(c.gestures).forEach((g, i) => {
    const run = fields(g).run;
    const prefix = path + '.gestures[' + i + '].run';
    checkVariant(run, prefix);
    checkNames(run, prefix);
    if (fields(run).kind === 'openScene')
      list(fields(run).args).forEach((arg, j) =>
        checkName(fields(arg).value, prefix + '.args[' + j + '].value'),
      );
  });
  list(c.drawing).forEach((s, i) => checkShape(s, path + '.drawing[' + i + ']'));
  list(c.frames).forEach((frame, i) =>
    list(fields(frame).overrides).forEach((s, j) =>
      checkShape(s, path + '.frames[' + i + '].overrides[' + j + ']'),
    ),
  );
  const names = new Set(
    [c.properties, c.internalTags, c.links].flatMap(list).map((item) => fields(item).name),
  );
  list(c.children).forEach((child, i) => {
    const { component, instance } = fields(child);
    const prefix = path + '.children[' + i + ']';
    const relative = fields(fields(component ?? instance).device).relative;
    if (typeof relative === 'string' && names.has(relative.split('.')[0])) {
      throw new Error(
        prefix +
          '.device — начало относительного пути «' +
          relative +
          '» совпадает с именем свойства, тега или ссылки родителя.',
      );
    }
    if (instance) checkNames(instance, prefix + '.instance');
    if (component) checkComponent(component, prefix + '.component');
  });
}

export function validateRustDocument(document: unknown) {
  const doc = fields(document);
  checkNames(doc, 'document');
  checkTags(doc.internalTags, 'document');
  list(doc.params).forEach((param, i) =>
    checkVariant(fields(param).target, 'document.params[' + i + '].target'),
  );
  if (doc.root) checkComponent(doc.root, 'document.root');
}
