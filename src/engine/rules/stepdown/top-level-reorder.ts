import { readOwned_src_engine_graph_ast_node_visitors } from "../../graph/ast/categorize";
import ts from "typescript";
import { extractFunctionName } from "../../graph/ast/function-name";
import {
	categorizeNodes,
	reconstructStatements,
	type FunctionNode
} from "../../graph/ast/categorize";
import {
	findAndRemoveLeafFunctions,
	topologicalSort as sortTopologically
} from "../../graph/algorithms";

const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });

export function reorderTopLevelOnly(
	sourceFile: ts.SourceFile,
	dependencyGraph: Map<string, string[]>
) {
	return printer.printFile(applyTopLevelReorder(sourceFile, dependencyGraph));
}

export function applyTopLevelReorder(
	sourceFile: ts.SourceFile,
	dependencyGraph: Map<string, string[]>
) {
	const categorized = categorizeNodes(sourceFile);

	const reorderedFunctions = reorderFunctions(
		readOwned_src_engine_graph_ast_node_visitors(categorized, "functions"),
		dependencyGraph,
		sourceFile
	);

	const newStatements = reconstructStatements(categorized, reorderedFunctions);

	return ts.factory.updateSourceFile(sourceFile, newStatements);
}

function reorderFunctions(
	functions: FunctionNode[],
	rawDependencies: Map<string, string[]>,
	sourceFile: ts.SourceFile
) {
	const sourceOrder = new Map<string, number>();
	const nameToFunc = new Map<string, FunctionNode>();

	for (const [i, f] of functions.entries()) {
		const name = extractFunctionName(
			readOwned_src_engine_graph_ast_node_visitors(f, "node"),
			sourceFile
		);

		if (name) {
			sourceOrder.set(name, i);

			nameToFunc.set(name, f);
		}
	}

	const { leafNames, remaining } = findAndRemoveLeafFunctions(rawDependencies, sourceOrder);

	const leafFunctions = leafNames.map((name) => nameToFunc.get(name)).filter(isFunctionNode);

	const sorted = sortTopologically(remaining, sourceOrder).reverse();

	const sortedFunctions = sorted.map((name) => nameToFunc.get(name)).filter(isFunctionNode);

	return [...sortedFunctions, ...leafFunctions];
}

function isFunctionNode(f: FunctionNode | undefined): f is FunctionNode {
	return f !== undefined;
}
