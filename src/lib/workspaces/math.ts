import { isConstantNode, isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode, parse } from "mathjs";

const OPERATORS = new Set(["+", "-", "*", "/", "^", "%"]);
const FUNCTIONS = new Set(["abs", "sqrt", "sin", "cos", "tan", "log", "ln", "exp", "min", "max"]);
const SYMBOLS = new Set(["x", "pi", "e"]);

/** Restrict mathjs AST nodes before evaluation; assignment, property access and arbitrary calls are rejected. */
export function calculateExpression(expression: string, scope: { x?: number } = {}): number {
  if (!expression.trim() || expression.length > 160) throw new Error("Enter an expression under 160 characters.");
  const root = parse(expression);
  root.traverse((node) => {
    if (isConstantNode(node)) {
      if (typeof node.value !== "number") throw new Error("Only numeric constants are supported.");
      return;
    }
    if (isSymbolNode(node)) {
      if (!SYMBOLS.has(node.name) && !FUNCTIONS.has(node.name)) throw new Error(`The symbol “${node.name}” is not allowed.`);
      return;
    }
    if (isParenthesisNode(node)) return;
    if (isOperatorNode(node)) {
      if (!OPERATORS.has(node.op) || node.implicit) throw new Error(`The operator “${node.op}” is not supported.`);
      return;
    }
    if (isFunctionNode(node)) {
      if (!isSymbolNode(node.fn) || !FUNCTIONS.has(node.fn.name)) throw new Error("That function is not allowed.");
      return;
    }
    throw new Error(`The expression contains unsupported syntax (${node.type}).`);
  });
  const value: unknown = root.evaluate(scope);
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("The expression did not produce a finite number.");
  return value;
}

export function graphExpression(expression: string, min = -10, max = 10, count = 81) {
  const points = Array.from({ length: count }, (_, i) => min + ((max - min) * i) / (count - 1));
  return points.flatMap((x) => {
    try { return [{ x, y: calculateExpression(expression, { x }) }]; }
    catch { return []; }
  });
}
