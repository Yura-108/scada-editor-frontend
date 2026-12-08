import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorTextFromBody, errorTextFromJson } from '@/core/access';
import { requestSaveScene } from '@/modules/editor/api/saveScene';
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

const saveRequest = { sceneId: 7, basedOnVersion: 4, components: [{}], kind: 'MANUAL' } as const;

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

  it('передаёт данные ручного конфликта в сравнение версий, сохраняя подпись и указатель JSON', async () => {
    mockSaveResponse(
      problem(409, 'merge_conflict', {
        baseVersion: 4,
        currentVersion: 5,
        conflicts: [
          {
            kind: 'deleted_by_them',
            entity: 'component',
            label: 'Мойка / Насос',
            path: '/root/children/0',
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
            path: '/root/children/0',
            base: '{"name":"Насос 1"}',
            yours: '{"name":"Насос 2"}',
            their_user: 'operator',
          },
        ],
      },
    });
  });

  it('не превращает общий 409 Rust и неполный конфликт слияния в предложение перезаписи', async () => {
    for (const body of [
      problem(409, 'conflict', { detail: 'Документ заблокирован' }),
      problem(409, 'merge_conflict', { baseVersion: 4, currentVersion: 5, conflicts: [] }),
    ]) {
      mockSaveResponse(body);
      const result = await requestSaveScene({ ...saveRequest, components: [{}] });
      expect(result).toEqual({ kind: 'failed', status: 409, text: JSON.stringify(body) });
    }
  });

  it('сохраняет обработку конфликта версий Java', async () => {
    const body = { error: 'version_mismatch', base_version: 4, current_version: 5 };
    mockSaveResponse(body, 'application/json');
    const result = await requestSaveScene({ ...saveRequest, components: [{}] });
    expect(result).toEqual({ kind: 'conflict', conflict: body });
  });
});
