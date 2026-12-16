# Права доступа

> Перенесено из CLAUDE.md без изменений. Держите в актуальном состоянии при правках этой области.

## Администрирование в режиме Rust

При заданном `RUST_GATEWAY_URL` страница `/admin` проверяет флаг `admin` профиля `/auth/me`.
Окончательное решение по каждому запросу принимает сервис auth. BFF допускает только операции
[контракта 4](https://github.com/Bidway/scada-editor-backend/blob/rust-main/rust/crates/contracts/docs/contract-4-auth-admin.md)
и отзыв сеансов. Изменения проходят проверку источника, ошибки сохраняют формат `problem+json`.

BFF преобразует `userId` в `id`, список прав в объект по `projectId`, а список путей в `{branches}` при записи.
Без управления сервис получает уровень 1. Для снятия доступа отправляются три флага `false`.
Флаг `templateLibrary` передаётся вместе с остальными флагами пользователя при каждом изменении карточки.
Смена своего пароля через `PUT /api/auth/me/password` очищает cookie Rust при ответе 204.

## Access roles: hide what the backend will refuse

Contract: `docs/contract/2026-10-15-access-roles-contract.md` (with a «Уточнения» section verified
against the backend). Per project a user has `view` / `operate` / `edit` + a level 1–10 (only with
`operate`); admins can do everything at level 10. **The backend refuses on its own** — every check
here is convenience, never protection.

- **Where rights come from.** `EditorProject.access` from the project list (the list itself only
  contains projects with at least one right; admins get full `access`). `grantOf(project, admin)`
  (`core/access/grants.ts`) is the only reader; hooks `useCurrentProjectGrant` /
  `getCurrentProjectGrant` live in `core/access/projectAccess.ts`. The admin flag is the JWT claim,
  decoded server-side in `(app)/layout.tsx` and handed to `useSessionUserStore` by
  `SessionUserBootstrap` (the cookie is httpOnly). Rights change without a new token — never
  read them from the token.
- **Denial bodies** are `{error: "FORBIDDEN", reason, requiredLevel?}` with no `message`;
  `describeDenial` / `errorTextFromBody` / `errorTextFromJson` (`core/access/accessErrors.ts`)
  translate them. Any new fetch error path must go through them or the toast shows «FORBIDDEN».
  `ACCESS_NOT_READY` (403) means "server is starting" — retry, not a denial.
- **Global logout**: `authInterceptor.ts` wraps `window.fetch` at module load (in `providers.tsx`,
  not an effect — child effects run first) and sends any 401 / 403 `USER_DISABLED` from `/api/*`
  to `/login?reason=session` (401) or `?reason=disabled` (`USER_DISABLED`); the login page shows why
  («Сеанс завершён — войдите снова.» / «Учётная запись отключена администратором.»,
  `LOGIN_LEAVE_MESSAGES`); the notice is cleared (`?reason` dropped via `history.replaceState`) on
  the first login attempt, so it never sits next to «Неверный логин или пароль». A 401 cannot tell an admin's «Завершить сеансы» from an expired session,
  so that text stays generic. Login/logout routes are exempt.
- **Sessions die all at once** (refresh *and* issued access tokens) on a password change, an admin
  password reset, disabling the user, or the admin card's «Завершить сеансы»
  (`POST /api/auth/admin/users/{id}/revoke-sessions`). This includes the current session:
  `ChangePasswordModal` and ending one's own sessions call `logoutToLogin()` (`core/access/sessionApi.ts`)
  instead of waiting for the next 401. Details — `docs/domain/backend-and-bff.md`, «Sessions».
- **Editor, `view` without `edit`**: local editing and undo stay; everything that writes is hidden
  (`canWrite` in `ToolsPanel`, computed by `modules/editor/ui/tools-panel/hooks/useToolbarAccess.ts`, separate from the existing `canEdit`) **and** refused in the store
  by `canWriteCurrentProject()` — `exportScene` (autosave silently), restore, create/delete scene,
  pins, the saved-property rename PUT. Operate-only projects are not shown in the editor/data/
  automation pickers and are reset on entering the editor.
- **Script `access_level`** rides as `ElementScript.accessLevel` through the same whitelists as
  `displayed` (`transformElements` ×2, `buildComponentTree` scene + palette); composition
  descriptors and `instantiateTemplate` copy scripts whole. Losing it silently makes the script
  level 1 — the backend cannot notice.
- **Monitor actions**: `runScriptOn` in `useRuntimeActions` (monitor engine) is the single refusal point — an `onClick`
  calls `runScript(name)` from JS, so the button cannot be disabled ahead of time. Without
  `operate` or below the level, no `ACTION` leaves and `showRuntimeNotice` draws the reason at the
  click point (`RuntimeNoticeLayer`); a server `ACTION_DENIED` lands at the same point
  (`actionPointsRef`, keyed by script id). Menu items get the reason via `unavailableReason`.
  «Опции» and the inspector need `operate` + level ≥ 9 (`canWriteDirectly`).
- **Monitor WS close codes**: `4403` → status `revoked` (no reconnect, back to the project list),
  `1008` → `rejected`, `1013` → reconnect after 4 s; `POST /sessions` 403 is terminal except
  `ACCESS_NOT_READY`.
- **Procedure levels** come from prod via `GET /api/runtime/projects/{id}/procedure-levels`
  (`useProcedureLevels` in `src/modules/monitor`, TanStack Query keyed by project and
  `releaseVersionNo`, so a new release re-reads them; any failure means empty levels = 1); `useProcedureControls().denied[op]` disables the buttons. The editor's
  `/api/editor/projects/{id}/procedure-levels` is the *draft* — it reaches the monitor only with a
  new prod release, like script levels.
- `tags/write` always carries `projectId` (400 without it); the backend writes only tags of that
  project's prod release.

## Ветки каталога (администрирование)

Ветка каталога — узел базы каналов вместе со всем, что под ним; без веток пользователям проекта
(кроме администраторов) база каналов пуста. Вкладка «Ветки каталога» (`modules/admin/ui/BranchesTab`)
выбирает их галочками в дереве базы каналов, а не текстом (#19 п. 2):

- проект подставляется сам — последний выбранный в других разделах (`lastProjectId`), иначе первый;
- дерево подгружается по раскрытию (`useCatalogTree`): площадки сразу, проекты площадки при её
  раскрытии, поддерево проекта одним запросом `fullHierarchy`;
- отметка узла — ветка; ветки под ней становятся лишними и убираются, узлы под отмеченной веткой
  показаны отмеченными и неактивными, у предков — частичная галочка (`checkStrictly`, отметки
  считает `lib/branchPaths`);
- сохранённые пути проверяются по базе: путь, которого нет, помечен «Такого пути нет в базе каналов»;
- у проекта без веток — предупреждение со списком пользователей (не администраторов с правами в
  проекте), которые не видят базу каналов.
