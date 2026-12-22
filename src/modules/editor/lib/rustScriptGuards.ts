import type {
  Node,
  Expression,
  IfStatement,
  ConditionalExpression,
  LogicalExpression,
} from 'acorn';
import { ancestor } from 'acorn-walk';

function defined(test: Expression, name: string, truth: boolean): boolean {
  if (test.type === 'LogicalExpression' && test.operator === (truth ? '&&' : '||'))
    return defined(test.left, name, truth) || defined(test.right, name, truth);
  if (
    test.type !== 'BinaryExpression' ||
    !(truth ? ['!==', '!='] : ['===', '==']).includes(test.operator)
  )
    return false;
  const [check, value] =
    test.left.type === 'Literal' ? [test.right, test.left] : [test.left, test.right];
  return (
    value.type === 'Literal' &&
    value.value === 'undefined' &&
    check.type === 'UnaryExpression' &&
    check.operator === 'typeof' &&
    check.argument.type === 'Identifier' &&
    check.argument.name === name
  );
}

// Защита действует только в выбранной ветке и не переносится в отложенный вызов.
export function guardedReads(ast: Node) {
  const reads = new Set<number>();
  ancestor(ast, {
    Identifier(id, _, parents) {
      for (let i = parents.length - 2; i >= 0; i--) {
        const parent = parents[i],
          child = parents[i + 1];
        if (
          ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(
            parent.type,
          )
        )
          break;
        if (
          parent.type === 'UnaryExpression' &&
          (parent as import('acorn').UnaryExpression).operator === 'typeof' &&
          child === id
        )
          reads.add(id.start);
        if (parent.type === 'LogicalExpression') {
          const p = parent as LogicalExpression;
          if (
            p.right === child &&
            p.operator !== '??' &&
            defined(p.left, id.name, p.operator === '&&')
          )
            reads.add(id.start);
        }
        if (parent.type === 'IfStatement' || parent.type === 'ConditionalExpression') {
          const p = parent as IfStatement | ConditionalExpression;
          if (child !== p.test && defined(p.test, id.name, child === p.consequent))
            reads.add(id.start);
        }
      }
    },
  });
  return reads;
}
