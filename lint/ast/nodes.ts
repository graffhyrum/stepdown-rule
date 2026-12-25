export interface AstNode {
	readonly type: string;

	readonly parent: AstNode | null;

	readonly [key: string]: unknown;
}

export interface IdentifierNode extends AstNode {
	readonly name: string;
}

export function isIdentifier(value: unknown): value is IdentifierNode {
	return isAstNode(value) && value.type === "Identifier" && typeof value["name"] === "string";
}

export function isFunctionInit(value: unknown) {
	return (
		isAstNode(value) &&
		(value.type === "ArrowFunctionExpression" || value.type === "FunctionExpression")
	);
}

export function isRanged(node: AstNode): node is AstNode & { range: [number, number] } {
	const range = node["range"];

	return (
		Array.isArray(range) &&
		range.length === 2 &&
		typeof range[0] === "number" &&
		typeof range[1] === "number"
	);
}

export function isAstNode(value: unknown): value is AstNode {
	return (
		typeof value === "object" && value !== null && "type" in value && typeof value.type === "string"
	);
}
