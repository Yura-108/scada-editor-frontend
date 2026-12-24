import { parse, type Node, type MemberExpression } from 'acorn';
import { guardedReads } from './rustScriptGuards';
import { ancestor } from 'acorn-walk';
import { analyze } from 'eslint-scope';
import { SCRIPT_MAX_CHARS } from '@/shared/contracts/rust/constants';
import { api, type DocumentScript } from './rustScripts';
import { checkClick } from './rustClick';

const builtins = new Set(
  'Math JSON Number String Boolean Array Object Date RegExp Error TypeError RangeError Map Set parseInt parseFloat isNaN isFinite undefined NaN Infinity'.split(
    ' ',
  ),
);
export type Issue = { line: number; message: string; warning: boolean };

function pathOf(member: MemberExpression) {
  let root = member.object;
  const parts: string[] = [];
  let dynamic = false;
  function add(n: MemberExpression) {
    if (!n.computed && n.property.type === 'Identifier') parts.unshift(n.property.name);
    else if (n.property.type === 'Literal' && typeof n.property.value === 'string')
      parts.unshift(n.property.value);
    else dynamic = true;
  }
  add(member);
  while (root.type === 'MemberExpression') {
    add(root);
    root = root.object;
  }
  return { root, parts, dynamic };
}

function stringLiteral(node: Node | undefined) {
  return node?.type === 'Literal' && typeof (node as import('acorn').Literal).value === 'string';
}

function parseScript(code: string) {
  return parse('"use strict";\n' + code, {
    ecmaVersion: 'latest',
    allowReturnOutsideFunction: true,
    locations: true,
    ranges: true,
  });
}

export function firstSyntaxError(scripts: DocumentScript[]) {
  for (const script of scripts) {
    try {
      parseScript(script.code);
    } catch (error) {
      if (error instanceof SyntaxError) {
        const line = (error as SyntaxError & { loc?: { line: number } }).loc?.line ?? 2;
        return script.label + ', строка ' + Math.max(1, line - 1);
      }
    }
  }
}

// Только статический анализ. Права записи, реальные пути и типы значений проверяет Rust при выпуске.
export function checkRustScript(
  script: Pick<DocumentScript, 'kind' | 'actions' | 'writes'>,
  code: string,
): Issue[] {
  const issues: Issue[] = [];
  const { kind } = script;
  function report(node: Node, message: string, warning = false) {
    const line = Math.max(1, (node.loc?.start.line ?? 2) - 1);
    if (
      issues.length < 50 &&
      !issues.some((i) => i.line === line && i.message === message && i.warning === warning)
    )
      issues.push({ message, warning, line });
  }
  if (code.includes('\0') || Array.from(code).length > SCRIPT_MAX_CHARS)
    return [
      {
        line: 1,
        warning: false,
        message: 'Допустимо до ' + SCRIPT_MAX_CHARS + ' символов без нулевого символа',
      },
    ];
  try {
    const ast = parseScript(code);
    const scope = analyze(ast as Parameters<typeof analyze>[0], {
      ecmaVersion: 2024,
      optimistic: true,
      ignoreEval: true,
    });
    const guarded = kind === 'binding' ? guardedReads(ast) : undefined;
    const globals = new Set<number>();
    for (const ref of scope.globalScope.through) {
      const id = ref.identifier as unknown as import('acorn').Identifier;
      globals.add(id.start);
      if (ref.isReadOnly() && guarded?.has(id.start)) continue;
      if (!builtins.has(id.name) && !api[kind].includes(id.name))
        report(id, 'Недоступное имя «' + id.name + '»', kind === 'binding');
      else if (ref.isWrite()) report(id, 'Нельзя переопределять «' + id.name + '»');
    }
    function checkWrite(target: Node) {
      if (target.type !== 'MemberExpression') return;
      const { root, parts, dynamic } = pathOf(target as MemberExpression);
      if (
        root.type === 'CallExpression' &&
        root.callee.type === 'Identifier' &&
        root.callee.name === 'data' &&
        globals.has(root.callee.start)
      )
        report(target, 'Данные таблицы доступны только для чтения');
      if (root.type !== 'Identifier' || !globals.has(root.start)) return;
      if (
        root.name === 'args' ||
        (['self', 'project'].includes(root.name) && kind !== 'action' && kind !== 'reaction')
      )
        report(target, 'Запись запрещена для «' + root.name + '»');
      else if (
        kind === 'reaction' &&
        root.name === 'self' &&
        !dynamic &&
        !script.writes?.includes(parts.join('.'))
      )
        report(target, 'Путь не объявлен в writes реакции');
    }
    function checkPath(node: Node, root: Node, literal: boolean) {
      if (root.type !== 'Identifier' || !globals.has(root.start)) return;
      const name = (root as import('acorn').Identifier).name;
      if (name !== 'self' && name !== 'project') return;
      if (kind === 'formula' && !literal)
        report(node, 'В формуле путь должен быть известен заранее');
      if (kind !== 'binding' && kind !== 'click') return;
      if (literal && name === 'project') return;
      report(
        node,
        name === 'self'
          ? 'В браузере укажите путь через точку, например self.V11.ST.'
          : 'В браузере укажите постоянный путь, например project["CIP.V101"].ST.',
        kind === 'binding',
      );
    }
    ancestor(ast, {
      Function(node) {
        if (node.async) report(node, 'Асинхронные функции недоступны');
      },
      ImportExpression(node) {
        report(node, 'Импорт недоступен');
      },
      Identifier(node, _, parents) {
        if (!globals.has(node.start) || !['self', 'project'].includes(node.name)) return;
        const parent = parents.at(-2);
        if (parent?.type !== 'MemberExpression' || (parent as MemberExpression).object !== node)
          report(node, 'Используйте ' + node.name + ' только в начале пути');
      },
      MemberExpression(node) {
        if (!node.computed) return;
        checkPath(node, pathOf(node).root, stringLiteral(node.property));
      },
      AssignmentExpression(node) {
        checkWrite(node.left);
      },
      UpdateExpression(node) {
        checkWrite(node.argument);
      },
      UnaryExpression(node) {
        if (node.operator === 'delete') checkWrite(node.argument);
      },
      CallExpression(node) {
        const callee = node.callee;
        if (
          callee.type === 'MemberExpression' &&
          !callee.computed &&
          callee.property.type === 'Identifier' &&
          callee.property.name === '$quality' &&
          callee.object.type === 'Identifier' &&
          callee.object.name === 'self' &&
          globals.has(callee.object.start) &&
          !stringLiteral(node.arguments[0])
        ) {
          if (kind === 'formula' || kind === 'click' || kind === 'binding')
            report(
              node,
              "Укажите постоянный путь в кавычках, например self.$quality('V11.ST').",
              kind === 'binding',
            );
        }
        if (kind !== 'click' || !globals.has(node.callee.start)) return;
        const issue = checkClick(node, script.actions);
        if (issue) report(node, issue);
      },
    });
  } catch (error) {
    if (error instanceof SyntaxError) {
      const loc = (error as SyntaxError & { loc?: { line: number; column: number } }).loc;
      return [
        {
          line: Math.max(1, (loc?.line ?? 2) - 1),
          message: 'Ошибка синтаксиса, позиция ' + ((loc?.column ?? 0) + 1),
          warning: false,
        },
      ];
    }
    return [
      {
        line: 1,
        message: 'Не удалось разобрать код. Проверьте структуру документа и скрипт.',
        warning: true,
      },
    ];
  }
  return issues.sort((a, b) => a.line - b.line);
}
