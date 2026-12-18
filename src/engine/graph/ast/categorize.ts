import ts from "typescript";
import { isFunctionLike } from "./utils";

/**
 * Categorize top-level statements in a source file.
 * Groups imports, function declarations, exports, and other statements.
 */
export function categorizeNodes(sourceFile: ts.SourceFile) {
	const result: CategorizedNodes = {
		imports: [],
		functions: [],
		exports: [],
		other: []
	};

	for (const node of sourceFile.statements) {
		if (isImport(node)) {
			result.imports.push(node);
		} else if (isExport(node)) {
			result.exports.push(node);
		} else if (isFunctionDeclaration(node)) {
			result.functions.push({ node });
		} else if (ts.isVariableStatement(node)) {
			handleVariableStatement(node, result);
		} else {
			result.other.push(node);
		}
	}

	return result;
}

function isImport(node: ts.Node) {
	return ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node);
}

function isExport(node: ts.Node) {
	return ts.isExportDeclaration(node);
}

function isFunctionDeclaration(node: ts.Node) {
	const hasName = "name" in node && !!node.name;

	return ts.isFunctionDeclaration(node) && hasName;
}

function handleVariableStatement(node: ts.VariableStatement, result: CategorizedNodes) {
	const declarationList = node.declarationList;

	for (const declaration of declarationList.declarations) {
		if (declaration.initializer && isFunctionLike(declaration.initializer)) {
			result.functions.push({ node });

			return;
		}
	}

	result.other.push(node);
}

/**
 * Reconstruct source file statements from categorized nodes and reordered functions.
 */
export function reconstructStatements(
	categorized: CategorizedNodes,
	reorderedFunctions: FunctionNode[]
) {
	return [
		...categorized.imports,
		...categorized.other,
		...reorderedFunctions.map((f) => f.node),
		...categorized.exports
	];
}

export interface FunctionNode {
	node: ts.Statement;
}

export interface CategorizedNodes {
	imports: ts.Statement[];
	functions: FunctionNode[];
	exports: ts.Statement[];
	other: ts.Statement[];
}

export function readOwned_src_engine_graph_ast_node_visitors<T extends object, K extends keyof T>(
	value: T,
	key: K
) {
	return value[key];
}
