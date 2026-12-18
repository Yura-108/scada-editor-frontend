import { afterEach, describe, expect, it, vi } from 'vitest';
import { readRustSaveConflict } from '@/core/project';
import { errorTextFromBody, errorTextFromJson } from '@/core/access';
import { requestSaveScene, type SaveSceneRequest } from '@/modules/editor/api/saveScene';
import { PROBLEM_JSON, PROBLEM_TYPE_PREFIX } from '@/shared/contracts/rust/constants';

function problem(status: number, code: string, extra: Record<string, unknown> = {}) {
  return { type: `${PROBLEM_TYPE_PREFIX}${code}`, title: code, status, code, ...extra };
}

function mockSaveResponse(body: unknown, contentType = PROBLEM_JSON) {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        Response.json(body, { status: 409, headers: { 'Content-Type': contentType } }),
      ),
  );
}

const saveRequest = {
  sceneId: 7,
  basedOnVersion: 4,
  components: [{}],
  kind: 'MANUAL',
} satisfies SaveSceneRequest;

afterEach(() => vi.unstubAllGlobals());

describe('ошибки Rust в редакторе', () => {
  it('показывает путь и причину первой ошибки валидации', () => {
    const body = problem(400, 'validation_failed', {
      errors: [
        { field: 'document.root.children[0].component.key', message: 'Ключ уже используется' },
      ],
    });
    expect(errorTextFromBody(400, JSON.stringify(body))).toBe(
      'document.root.children[0].component.key: Ключ уже используется',
    );
  });

  it('переводит отказ с требуемым уровнем и временную недоступность прав', () => {
    expect(
      errorTextFromJson(
        403,
        problem(403, 'forbidden', { reason: 'level_too_low', requiredLevel: 6 }),
      ),
    ).toBe('Нужен уровень доступа 6');
    expect(
      errorTextFromJson(503, problem(503, 'service_unavailable', { reason: 'access_not_ready' })),
    ).toBe('Сервер запускается, повторите через несколько секунд');
  });

  it('для незнакомого кода использует HTTP-статус и сохраняет старые сообщения Java', () => {
    const body = problem(503, 'future_error', { detail: 'Дополнительная информация' });
    expect(errorTextFromBody(503, JSON.stringify(body))).toBe('Ошибка 503');
    expect(errorTextFromJson(403, { error: 'FORBIDDEN', reason: 'NO_EDIT' })).toBe(
      'Только просмотр — сохранение недоступно',
    );
    expect(errorTextFromBody(400, '{"message":"Имя занято"}')).toBe('Имя занято');
  });

  it('передаёт свежий номер версии при конфликте автосохранения', async () => {
    mockSaveResponse(problem(409, 'version_mismatch', { baseVersion: 4, currentVersion: 5 }));

    const result = await requestSaveScene({ ...saveRequest, components: [], kind: 'AUTOSAVE' });
    expect(result).toEqual({
      kind: 'conflict',
      conflict: { error: 'version_mismatch', base_version: 4, current_version: 5 },
    });
  });

  it('передаёт данные ручного конфликта в сравнение версий, сохраняя подпись и ключ узла', async () => {
    mockSaveResponse(
      problem(409, 'merge_conflict', {
        baseVersion: 4,
        currentVersion: 5,
        conflicts: [
          {
            kind: 'deleted_by_them',
            entity: 'component',
            label: 'Мойка / Насос',
            node: 'pump',
            items: [],
            base: { name: 'Насос 1' },
            yours: { name: 'Насос 2' },
            theirAuthor: 'operator',
          },
        ],
      }),
    );

    const result = await requestSaveScene({ ...saveRequest, components: [{}] });
    expect(result).toEqual({
      kind: 'conflict',
      conflict: {
        error: 'merge_conflict',
        base_version: 4,
        current_version: 5,
        conflicts: [
          {
            kind: 'DELETED_BY_THEM',
            entity: 'component',
            label: 'Мойка / Насос',
            node: 'pump',
            items: [],
            base: '{"name":"Насос 1"}',
            yours: '{"name":"Насос 2"}',
            their_user: 'operator',
          },
        ],
      },
    });
  });

  it('показывает корректные строки Rust и отмечает неполное сравнение', async () => {
    mockSaveResponse(
      problem(409, 'merge_conflict', {
        baseVersion: 4,
        currentVersion: 5,
        conflicts: [
          { kind: 'unknown', path: '/root', entity: 'component' },
          {
            kind: 'both_modified',
            node: 'root',
            items: [{ list: 'drawing', key: 'valve' }],
            entity: 'shape',
            label: 'Клапан',
            base: { x: 20 },
            yours: { x: 40 },
            theirs: { x: 60 },
          },
          null,
        ],
      }),
    );

    expect(await requestSaveScene(saveRequest)).toEqual({
      kind: 'conflict',
      conflict: {
        error: 'merge_conflict',
        base_version: 4,
        current_version: 5,
        incomplete: true,
        conflicts: [
          expect.objectContaining({ label: 'Клапан', yours: '{"x":40}', theirs: '{"x":60}' }),
        ],
      },
    });
  });

  const conflict = {
    kind: 'both_modified',
    label: 'Насос',
    entity: 'item',
    base: {},
    yours: {},
    theirs: {},
  };
  const parse = (rows: unknown[], currentVersion = 5) =>
    readRustSaveConflict(
      problem(409, 'merge_conflict', { baseVersion: 4, currentVersion, conflicts: rows }),
    );

  it('сохраняет адреса заголовка, жеста, отличия кадра и поддеревья при переносе', () => {
    const items = [
      { list: 'frames', key: 'stop' },
      { list: 'overrides', key: 'valve' },
    ];
    const tree = { children: [{ key: 'pump' }] };
    const result = parse([
      { ...conflict, items: [] },
      { ...conflict, node: 'root', items },
      {
        ...conflict,
        node: 'root',
        items: [{ list: 'gestures', key: 'click' }],
        kind: 'both_added',
        base: undefined,
      },
      {
        ...conflict,
        node: 'deleted',
        items: [],
        kind: 'deleted_by_you',
        yours: undefined,
        theirs: tree,
      },
      { ...conflict, node: 'cycle', items: [], base: tree, yours: tree, theirs: tree },
    ]);
    expect(result?.incomplete).toBeUndefined();
    const subtree = JSON.stringify(tree);
    expect(result?.conflicts).toMatchObject([
      { items: [] },
      { node: 'root', items },
      { kind: 'BOTH_ADDED', items: [{ list: 'gestures', key: 'click' }] },
      { kind: 'DELETED_BY_YOU', theirs: subtree },
      { node: 'cycle', base: subtree, yours: subtree, theirs: subtree },
    ]);
  });

  it('оставляет строку без items для просмотра и запрещает перезапись', () => {
    expect(parse([conflict])).toMatchObject({ incomplete: true, conflicts: [{ label: 'Насос' }] });
    expect(parse([{ ...conflict, items: [] }], 4)?.incomplete).toBe(true);
    expect(readRustSaveConflict({ conflicts: [conflict] })).toBeNull();
  });

  it.each([
    { items: null },
    { items: [null] },
    { items: [{ list: 'drawing' }] },
    { items: [{ list: '', key: 'a' }] },
    { items: [{ list: 'drawing', key: 0 }] },
    { items: [], node: '' },
    { items: [], yours: undefined },
  ])('блокирует неполное сравнение %j', (bad) => {
    expect(parse([{ ...conflict, ...bad }])).toMatchObject({ incomplete: true, conflicts: [] });
  });

  it.each([[], [null], undefined])(
    'оставляет конфликт без пригодных строк: %j',
    async (conflicts) => {
      mockSaveResponse(
        problem(409, 'merge_conflict', {
          baseVersion: 4,
          currentVersion: 5,
          conflicts,
        }),
      );

      expect(await requestSaveScene(saveRequest)).toEqual({
        kind: 'conflict',
        conflict: {
          error: 'merge_conflict',
          base_version: 4,
          current_version: 5,
          incomplete: true,
          conflicts: [],
        },
      });
    },
  );

  it('оставляет сообщение о конфликте без достоверной серверной версии', async () => {
    mockSaveResponse(problem(409, 'merge_conflict', { baseVersion: 4, currentVersion: '5' }));

    expect(await requestSaveScene(saveRequest)).toMatchObject({
      kind: 'conflict',
      conflict: { error: 'merge_conflict', current_version: null, incomplete: true },
    });
  });

  it('оставляет общий 409 Rust ошибкой сохранения', async () => {
    const body = problem(409, 'conflict', { detail: 'Документ заблокирован' });
    mockSaveResponse(body);
    expect(await requestSaveScene(saveRequest)).toEqual({
      kind: 'failed',
      status: 409,
      text: JSON.stringify(body),
    });
  });

  it('сохраняет обработку конфликта версий Java', async () => {
    const body = { error: 'version_mismatch', base_version: 4, current_version: 5 };
    mockSaveResponse(body, 'application/json');
    const result = await requestSaveScene({ ...saveRequest, components: [{}] });
    expect(result).toEqual({ kind: 'conflict', conflict: body });
  });
});
