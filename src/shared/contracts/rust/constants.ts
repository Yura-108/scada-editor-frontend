// Контракт SCADA v1.31.0. Сгенерировано: cargo xtask gen-contracts. Не править руками.

/** Строк на странице журнала действий, если limit не задан. */
export const ACTION_LOG_PAGE_DEFAULT = 100;

/** Наибольшее число строк на странице журнала действий. */
export const ACTION_LOG_PAGE_MAX = 1000;

/** Префикс всех путей REST. */
export const API_PREFIX = "/api/v1";

/** Наибольшее число тегов в запросе тренда архива. */
export const ARCHIVE_TAGS_MAX = 20;

/** Наибольшее число точек серии тренда архива. */
export const ARCHIVE_POINTS_MAX = 10000;

/** Точек серии тренда архива, если maxPoints не задан. */
export const ARCHIVE_POINTS_DEFAULT = 1000;

/** Наибольшее число тегов перемотки архива. */
export const REPLAY_TAGS_MAX = 5000;

/** Изменений на странице перемотки архива. */
export const REPLAY_PAGE_SIZE = 10000;

/** Тип содержимого ответа с ошибкой. */
export const PROBLEM_JSON = "application/problem+json";

/** Начало URI вида ошибки: type = префикс и code. */
export const PROBLEM_TYPE_PREFIX = "urn:scada:problem:";

/** Наибольший размер тела запроса в байтах; больше — 413. */
export const REQUEST_BODY_LIMIT_BYTES = 1048576;

/** Параметр query с одноразовым билетом при подключении WebSocket. */
export const WS_TICKET_PARAM = "ticket";

/** Код закрытия WebSocket: сеанс завершён (токены отозваны, пользователь отключён или удалён). Уводить на вход. */
export const WS_CLOSE_SESSION_ENDED = 4401;

/** Код закрытия WebSocket: доступ к проекту отозван. Показать сообщение и не переподключаться. */
export const WS_CLOSE_ACCESS_REVOKED = 4403;

/** Код закрытия WebSocket: повторите позже. */
export const WS_CLOSE_TRY_AGAIN_LATER = 1013;

/** Наибольший размер кадра WebSocket в байтах. */
export const WS_MAX_FRAME_BYTES = 4194304;

/** POST: вход по логину и паролю. Тело LoginRequest, ответ TokenPair. */
export const AUTH_LOGIN = "/api/v1/auth/login";

/** POST: обновление пары токенов. Тело RefreshTokenRequest, ответ TokenPair. */
export const AUTH_REFRESH = "/api/v1/auth/refresh";

/** POST: выход. Тело RefreshTokenRequest, ответ 204 без тела. */
export const AUTH_LOGOUT = "/api/v1/auth/logout";

/** POST: билет для подключения WebSocket. Ответ WsTicket. */
export const AUTH_WS_TICKET = "/api/v1/auth/ws-ticket";

/** GET: текущий пользователь и его права. Ответ CurrentUser. */
export const AUTH_ME = "/api/v1/auth/me";

/** POST, только администратор: завершить все сеансы пользователя. Ответ 204 без тела. */
export const AUTH_REVOKE_SESSIONS = "/api/v1/auth/admin/users/{userId}/revoke-sessions";

/** PUT: смена своего пароля. Тело ChangePasswordRequest, ответ 204; все сеансы, включая текущий, завершаются. */
export const AUTH_ME_PASSWORD = "/api/v1/auth/me/password";

/** Только администратор. GET: ответ UserList. POST: тело CreateUserRequest, ответ 201 с UserSummary. */
export const AUTH_ADMIN_USERS = "/api/v1/auth/admin/users";

/** Только администратор. PUT: тело UpdateUserRequest, ответ UserSummary. DELETE: ответ 204 без тела. */
export const AUTH_ADMIN_USER = "/api/v1/auth/admin/users/{userId}";

/** PUT, только администратор: сброс пароля. Тело SetPasswordRequest, ответ 204; сеансы пользователя завершаются. */
export const AUTH_ADMIN_USER_PASSWORD = "/api/v1/auth/admin/users/{userId}/password";

/** GET, только администратор: права пользователя по проектам. Ответ UserProjects. */
export const AUTH_ADMIN_USER_PROJECTS = "/api/v1/auth/admin/users/{userId}/projects";

/** PUT, только администратор: права пользователя в проекте. Тело GrantRequest, ответ 204; все false — снять права. */
export const AUTH_ADMIN_USER_PROJECT = "/api/v1/auth/admin/users/{userId}/projects/{projectId}";

/** Только администратор. GET: ветки каталога проекта, ответ BranchList. PUT: тело BranchList, ответ 204. */
export const AUTH_ADMIN_PROJECT_BRANCHES = "/api/v1/auth/admin/projects/{projectId}/branches";

/** POST, только администратор: пересобрать опубликованные права. Ответ 204. */
export const AUTH_ADMIN_RESYNC = "/api/v1/auth/admin/resync";

/** GET: площадки, через которые виден хоть один читаемый узел. Ответ SiteList. */
export const CHANNEL_SITES = "/api/v1/channel/sites";

/** GET: query NodeQuery, ответ NodeList — только читаемые узлы. POST: тело CreateNode, ответ 201 с CreateNodeResult. */
export const CHANNEL_NODES = "/api/v1/channel/nodes";

/** DELETE: узел и его параметры, ответ 204; у узла есть потомки — 409 с их числом, с query cascade=true — всё поддерево одной пачкой журнала. Корень ветки проекта и выше — только администратор. */
export const CHANNEL_NODE = "/api/v1/channel/nodes/{path}";

/** POST: тело CreateParam, ответ 201 с ParamView. PATCH: тело UpdateParams, ответ UpdateParamsResult; всё или ничего. */
export const CHANNEL_PARAMS = "/api/v1/channel/params";

/** DELETE: параметр, ответ 204. */
export const CHANNEL_PARAM = "/api/v1/channel/params/{paramId}";

/** GET: справочник типов параметров, ответ ParamTypeList. */
export const CHANNEL_PARAM_TYPES = "/api/v1/channel/param-types";

/** GET: шаблоны узлов, ответ TemplateList. */
export const CHANNEL_TEMPLATES = "/api/v1/channel/templates";

/** POST: тело LockRequest, ответ LockResult — захваченные пути (TTL 300 с). DELETE: тело LockRequest, ответ LockResult — снятые и свободные. */
export const CHANNEL_LOCKS = "/api/v1/channel/locks";

/** GET: query JournalQuery, ответ JournalList — записи о читаемых узлах, новые первыми. */
export const CHANNEL_JOURNAL = "/api/v1/channel/journal";

/** GET: записи пачки по sequence, ответ JournalList. */
export const CHANNEL_JOURNAL_BATCH = "/api/v1/channel/journal/batches/{batchId}";

/** POST: тело UndoRequest, ответ UndoResult — неотменённые id. Каждая запись — отдельно. */
export const CHANNEL_UNDO = "/api/v1/channel/undo";

/** POST: отмена пачки целиком, ответ 204; нечего отменять — 404. */
export const CHANNEL_UNDO_BATCH = "/api/v1/channel/undo/batches/{batchId}";

/** POST, multipart: file, site, project, необязательные io и objects. Ответ 201 с ImportReport; проект уже есть — 409. */
export const CHANNEL_IMPORT_CDBX = "/api/v1/channel/import/cdbx";

/** DELETE, только администратор: импортированный проект целиком, ответ 204; не импортирован — 409. */
export const CHANNEL_IMPORT_PROJECT = "/api/v1/channel/import/{site}/{project}";

/** GET: query root, controllerId, endpoint. Ответ text/plain — блок controllers.yaml шлюза. */
export const CHANNEL_EXPORT_GATEWAY = "/api/v1/channel/export/gateway";

/** POST, только администратор: перепубликовать channel.tag-settings целиком. Ответ 202. */
export const CHANNEL_TAG_SETTINGS_RESYNC = "/api/v1/channel/tag-settings/resync";

/** Наибольшая длина сегмента пути узла в символах. */
export const SEGMENT_MAX_CHARS = 200;

/** Наибольшая длина пути узла в символах. */
export const PATH_MAX_CHARS = 1000;

/** Наибольшая длина значения параметра в символах. */
export const PARAM_VALUE_MAX_CHARS = 10000;

/** Наибольшее число узлов, удаляемых вместе с узлом за один запрос. */
export const CASCADE_MAX = 100000;

/** Наибольшее число элементов в одном запросе списком. */
export const LIST_MAX = 1000;

/** Наибольший размер запроса импорта .cdbx в байтах. */
export const IMPORT_BODY_LIMIT_BYTES = 33554432;

/** Наибольшая длина логина в символах. */
export const LOGIN_MAX_CHARS = 50;

/** Наименьшая длина нового логина в символах. */
export const LOGIN_MIN_CHARS = 3;

/** Наибольшая длина пароля в символах. */
export const PASSWORD_MAX_CHARS = 100;

/** Наименьшая длина нового пароля в символах. */
export const PASSWORD_MIN_CHARS = 6;

/** Наибольшая длина нового пароля в байтах UTF-8: буква кириллицы занимает 2 байта. */
export const PASSWORD_MAX_BYTES = 72;

/** Наибольшая длина refresh-токена в символах. */
export const REFRESH_TOKEN_MAX_CHARS = 256;

/** Наименьший уровень доступа к проекту. */
export const ACCESS_LEVEL_MIN = 1;

/** Наибольший уровень доступа к проекту. */
export const ACCESS_LEVEL_MAX = 10;

/** Наибольшая длина ветки каталога в символах. */
export const BRANCH_MAX_CHARS = 255;

/** Наибольшее число веток каталога у проекта. */
export const BRANCHES_MAX = 256;

/** PUT: сохранить документ. {doc} — адрес документа. Тело SaveRequest, ответ SaveResponse. */
export const DOC_SAVE = "{doc}";

/** GET: список версий документа. Query VersionListQuery, ответ VersionList. */
export const DOC_VERSIONS = "{doc}/versions";

/** GET: одна версия документа. Ответ VersionContent. */
export const DOC_VERSION = "{doc}/versions/{versionNo}";

/** GET: документ на момент времени. Query AtQuery, ответ VersionContent. */
export const DOC_AT = "{doc}/at";

/** POST: восстановить версию новой версией вида restore. Ответ SaveResponse. */
export const DOC_RESTORE = "{doc}/versions/{versionNo}/restore";

/** Сколько версий в списке без limit. */
export const VERSION_LIST_DEFAULT_LIMIT = 100;

/** Наибольший limit списка версий. */
export const VERSION_LIST_MAX_LIMIT = 500;

/** GET: проекты с правами вызывающего, ответ ProjectList. POST, только администратор: тело CreateProject, ответ 201 с Project. */
export const EDITOR_PROJECTS = "/api/v1/editor/projects";

/** Только администратор. PATCH: тело RenameProject, ответ Project. DELETE: проект со сценами, ответ 204. */
export const EDITOR_PROJECT = "/api/v1/editor/projects/{projectId}";

/** GET: сцены проекта, ответ SceneList. POST: тело SceneDocument, ответ 201 с SaveResponse; имя занято — 409. */
export const EDITOR_PROJECT_SCENES = "/api/v1/editor/projects/{projectId}/scenes";

/** Документ ProjectDocument: GET — VersionContent, PUT — SaveRequest; история — пути DOC_*. */
export const EDITOR_PROJECT_SETTINGS = "/api/v1/editor/projects/{projectId}/settings";

/** Документ SceneDocument: GET — VersionContent, PUT — SaveRequest со слиянием, DELETE ?basedOnVersion — 204; история — пути DOC_*. */
export const EDITOR_SCENE = "/api/v1/editor/scenes/{sceneId}";

/** GET: библиотека шаблонов, ответ ComponentTemplateList. POST, право на библиотеку: query CreateTemplateQuery, тело TemplateDocument, ответ 201 с SaveResponse. */
export const EDITOR_TEMPLATES = "/api/v1/editor/templates";

/** POST, право на библиотеку: перенос шаблонов в группу, тело MoveTemplates, ответ 204. */
export const EDITOR_TEMPLATES_GROUP = "/api/v1/editor/templates/group";

/** Документ TemplateDocument: GET, PUT без слияния, DELETE ?basedOnVersion (есть экземпляры — 409); история — пути DOC_*. */
export const EDITOR_TEMPLATE = "/api/v1/editor/templates/{templateId}";

/** POST, edit в проекте: тело UpgradeRequest, ответ UpgradeReport. */
export const EDITOR_TEMPLATE_UPGRADE = "/api/v1/editor/projects/{projectId}/templates/{templateId}/upgrade";

/** POST, edit в проекте: тело InternalTagCheck, ответ InternalTagCheckResult. */
export const EDITOR_INTERNAL_TAG_CHECK = "/api/v1/editor/projects/{projectId}/internal-tags/check";

/** Наибольшая длина группы шаблонов в символах. */
export const TEMPLATE_GROUP_MAX_CHARS = 100;

/** Наибольшее число шаблонов в запросе переноса в группу. */
export const MOVE_TEMPLATES_MAX = 1000;

/** Наибольшее число сцен в запросе перевода экземпляров. */
export const UPGRADE_SCENES_MAX = 1000;

/** Наибольший размер тела запроса editor в байтах. */
export const DOCUMENT_BODY_LIMIT_BYTES = 16777216;

/** Версия формата документов модели: поле v сцены, шаблона и проекта. */
export const MODEL_FORMAT_VERSION = 1;

/** Наибольшая длина строкового значения в символах. */
export const VALUE_MAX_CHARS = 10000;

/** Наибольшая длина ключа элемента документа: A–Z, a–z, 0–9, _ и -. */
export const KEY_MAX_CHARS = 64;

/** Наибольшая длина имени для скриптов и адресов в символах. */
export const NAME_MAX_CHARS = 200;

/** Наибольшая длина подписи и короткой строки в символах. */
export const LABEL_MAX_CHARS = 200;

/** Наибольшая длина описания в символах. */
export const DESCRIPTION_MAX_CHARS = 2000;

/** Наибольшая длина текста фигуры и ячейки в символах. */
export const TEXT_MAX_CHARS = 10000;

/** Наибольшая длина скрипта в символах. */
export const SCRIPT_MAX_CHARS = 65536;

/** Наименьший уровень оператора у действия и писателя. */
export const LEVEL_MIN = 1;

/** Наибольший уровень оператора у действия и писателя. */
export const LEVEL_MAX = 10;

/** Служебная часть пути в области компонента: родитель. */
export const PARENT = "$parent";

/** Наибольшее число фигур в компоненте. */
export const SHAPES_MAX = 5000;

/** Наибольшее число кадров в компоненте. */
export const FRAMES_MAX = 64;

/** Наибольшее число чисел в points фигуры. */
export const POINTS_MAX = 20000;

/** Наибольшее число строк и столбцов таблицы. */
export const TABLE_SIDE_MAX = 1000;

/** Наибольшее число перьев тренда. */
export const PENS_MAX = 64;

/** Наибольшая длина данных пути SVG (d) в символах. */
export const PATH_DATA_MAX_CHARS = 200000;

/** Наибольшая длина src картинки в символах. */
export const IMAGE_SRC_MAX_CHARS = 2000000;

/** Наибольшее число аргументов действия. */
export const ARGS_MAX = 32;

/** Наибольший размер аргументов действия в JSON, байт. */
export const ACTION_ARGS_MAX_BYTES = 4096;

/** Таймаут пачки биндингов в воркере, мс. */
export const BINDING_TIMEOUT_MS = 200;

/** Таймаут скрипта клика в воркере, мс. */
export const CLICK_TIMEOUT_MS = 1000;

/** Наибольшее число пунктов showMenu. */
export const MENU_ITEMS_MAX = 32;

/** Наибольшее число префиксов пути у топика экземпляра runtime. */
export const PATH_PREFIXES_MAX = 256;

/** Сколько непокрытых путей показывает отказ paths_uncovered. */
export const UNCOVERED_SHOWN = 100;

/** POST: сеанс монитора. Ответ 201 SessionCreated. */
export const RUNTIME_PROJECT_SESSIONS = "/api/v1/runtime/projects/{projectId}/sessions";

/** DELETE: закрыть свой сеанс монитора. Ответ 204. */
export const RUNTIME_SESSION = "/api/v1/runtime/sessions/{sessionId}";

/** GET: раскрытые сцены выпуска. Ответ MonitorSceneList. */
export const RUNTIME_PROJECT_SCENES = "/api/v1/runtime/projects/{projectId}/scenes";

/** GET ?sceneId=: раскрытая сцена. Ответ MonitorScene. */
export const RUNTIME_PROJECT_SCENE = "/api/v1/runtime/projects/{projectId}/scene";

/** GET: объекты инспектора. Ответ ObjectList. */
export const RUNTIME_PROJECT_OBJECTS = "/api/v1/runtime/projects/{projectId}/objects";

/** GET ?componentId=: значения тегов компонента. Ответ ProjectValues. */
export const RUNTIME_COMPONENT_VALUES = "/api/v1/runtime/projects/{projectId}/component-values";

/** Начало пути WebSocket монитора; путь целиком — SessionCreated.wsPath. */
export const RUNTIME_WS_PREFIX = "/ws/runtime";

/** Заголовок ответа с номером выпуска. */
export const RELEASE_VERSION_HEADER = "x-release-version";

/** POST: прямая запись тегов ПЛК. Тело WriteValues, ответ WriteResults. */
export const RUNTIME_PROJECT_VALUES_WRITE = "/api/v1/runtime/projects/{projectId}/values/write";

/** Наибольшее число значений в одном запросе записи. */
export const WRITE_VALUES_MAX = 100;

/** До скольких символов обрезается текст шлюза в исходе записи. */
export const GATEWAY_MESSAGE_MAX_CHARS = 500;

/** Срок ожидания исхода записи по умолчанию, мс: дольше — NO_CONFIRMATION. */
export const COMMAND_TIMEOUT_MS = 5000;

/** Уровень доступа для прямой записи по умолчанию. */
export const DIRECT_WRITE_LEVEL = 9;

/** Как часто runtime продлевает аренду командного топика, мс. */
export const LEASE_RENEW_MS = 5000;

/** Срок аренды командного топика, мс. */
export const LEASE_TTL_MS = 15000;

/** Сколько мс шлюз исполняет команду после отправки. */
export const COMMAND_MAX_AGE_MS = 30000;

/** Запас на расхождение часов машин при передаче командного топика, мс. */
export const CLOCK_SKEW_MS = 5000;

/** Наибольшая длина id сцены или компонента в query монитора. */
export const MONITOR_ID_MAX_CHARS = 4096;

/** Как часто монитор получает накопленные изменения, мс. */
export const FLUSH_INTERVAL_MS = 40;

/** Через сколько мс тишины сервер шлёт пульс монитору. */
export const KEEPALIVE_MS = 5000;

/** Сколько мс монитор может молчать до закрытия 1001 idle. */
export const CLIENT_IDLE_MS = 60000;

/** Сколько мс живёт сеанс монитора без WebSocket. */
export const SESSION_ABANDONED_MS = 300000;

/** Наибольшее число сеансов монитора одного пользователя. */
export const SESSIONS_PER_USER_MAX = 20;

/** Наибольшее число сеансов монитора на экземпляре runtime. */
export const SESSIONS_MAX = 2000;

/** Наибольшее число добавочных тегов в subscribeScene. */
export const SUBSCRIBE_EXTRA_TAGS_MAX = 1000;

/** Код закрытия WebSocket: проект выведен или клиент молчит. */
export const WS_CLOSE_GOING_AWAY = 1001;

/** Код закрытия WebSocket: нарушено правило подключения. */
export const WS_CLOSE_POLICY = 1008;

/** Путь WebSocket уведомлений редактора; билет — в query. */
export const EDITOR_WS = "/ws/editor";

/** Наибольшее число документов в кадре watch. */
export const WATCH_DOCUMENTS_MAX = 16;

/** Наибольшее число соединений /ws/editor одного пользователя. */
export const CONNECTIONS_PER_USER_MAX = 20;

/** Наибольший размер кадра клиента /ws/editor в байтах. */
export const EDITOR_CLIENT_FRAME_MAX_BYTES = 4096;

/** Наибольшее число путей в writes реакции и triggers биндинга. */
export const SCOPE_LIST_MAX = 64;

/** Наибольшее число писателей внутреннего тега. */
export const WRITERS_MAX = 16;

/** Наибольшее число рецептов в писателе recipes. */
export const RECIPES_MAX = 64;

/** Наибольшая глубина дерева компонентов, считая корень. */
export const DEPTH_MAX = 16;

/** Наибольшее число компонентов и экземпляров в документе. */
export const COMPONENTS_MAX = 10000;

/** Наибольшее число свойств, тегов, действий, реакций, биндингов — каждого. */
export const ITEMS_MAX = 1000;

/** Наибольшее число ссылок в компоненте. */
export const LINKS_MAX = 64;

/** Наибольшее число параметров сцены, шаблона или аргументов экземпляра. */
export const PARAMS_MAX = 64;

/** Наибольшее число значений параметра сцены. */
export const PARAM_VALUES_MAX = 1000;
