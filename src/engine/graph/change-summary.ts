import ts from "typescript";
import type { FixChanges } from "../types";
import type { IFileService } from "../../services/types";
import { findNodes } from "./ast-node-visitors";
import { isFunctionLike } from "./ast-utils";

const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });

interface ContentShape {
	functions: string[];
	statements: StatementPlacement[];
}

interface StatementPlacement {
	key: string;
	functionsBefore: number;
}

export function summarizeChanges(
	original: string,
	fixed: string,
	filePath: string,
	service: IFileService,
): FixChanges {
	const before = describeContent(original, filePath, service);
	const after = describeContent(fixed, filePath, service);

	return {
		functionsReordered: countMovedFunctions(before.functions, after.functions),
		statementsMoved: countMovedStatements(before.statements, after.statements),
	};
}

function describeContent(content: string, filePath: string, service: IFileService): ContentShape {
	const { sourceFile } = service.parseContent(content, filePath);
	const occurrence = new Map<string, number>();
	const functions = findNodes(sourceFile, (node) => functionName(node) !== null).map((node) =>
		nextKey(occurrence, functionName(node) as string),
	);

	let functionsBefore = 0;
	const statements: StatementPlacement[] = [];

	for (const statement of sourceFile.statements) {
		if (functionName(statement) !== null) {
			functionsBefore++;
			continue;
		}

		statements.push({
			key: printer.printNode(ts.EmitHint.Unspecified, statement, sourceFile),
			functionsBefore,
		});
	}

	return { functions, statements };
}

function countMovedFunctions(before: string[], after: string[]): number {
	const positions = new Map(before.map((key, index) => [key, index]));
	let moved = 0;

	for (const [index, key] of after.entries()) {
		const original = positions.get(key);

		if (original !== undefined && original !== index) moved++;
	}

	return moved;
}

function countMovedStatements(before: StatementPlacement[], after: StatementPlacement[]): number {
	const positions = new Map(before.map((statement) => [statement.key, statement.functionsBefore]));
	let moved = 0;

	for (const statement of after) {
		const original = positions.get(statement.key);

		if (original !== undefined && original !== statement.functionsBefore) moved++;
	}

	return moved;
}

function nextKey(occurrence: Map<string, number>, name: string): string {
	const index = occurrence.get(name) ?? 0;

	occurrence.set(name, index + 1);

	return `${index}:${name}`;
}

function functionName(node: ts.Node): string | null {
	if (ts.isFunctionDeclaration(node)) return node.name?.getText() ?? null;

	if (ts.isVariableStatement(node)) {
		for (const declaration of node.declarationList.declarations) {
			if (
				declaration.initializer &&
				isFunctionLike(declaration.initializer) &&
				ts.isIdentifier(declaration.name)
			) {
				return declaration.name.getText();
			}
		}
	}

	return null;
}
