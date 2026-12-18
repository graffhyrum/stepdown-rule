import ts from "typescript";

/**
 * Find the first node matching a predicate.
 */
export function findFirstNode(node: ts.Node, predicate: (node: ts.Node) => boolean) {
	const found: ts.Node[] = [];

	visitAllNodes(node, (n) => {
		if (found.length === 0 && predicate(n)) found.push(n);
	});

	return found[0] ?? null;
}

/**
 * Find all nodes matching a predicate in a tree.
 */
export function findNodes(node: ts.Node, predicate: (node: ts.Node) => boolean) {
	const results: ts.Node[] = [];

	visitAllNodes(node, (n) => {
		if (predicate(n)) {
			results.push(n);
		}
	});

	return results;
}

/**
 * Apply a visitor function to all nodes in a tree.
 */
export function visitAllNodes(node: ts.Node, visitor: (node: ts.Node) => void): void {
	visitor(node);

	ts.forEachChild(node, (child) => visitAllNodes(child, visitor));
}
