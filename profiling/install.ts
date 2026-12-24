import { mock } from "bun:test";
import type ts from "typescript";

import * as commonActual from "../src/services/file-service-common";
import * as fileServiceActual from "../src/services/FileService";
import * as extractionActual from "../src/engine/graph/function-extraction";
import * as callGraphActual from "../src/engine/graph/ast/call-graph";
import * as algorithmsActual from "../src/engine/graph/algorithms";
import * as pipelineActual from "../src/engine/pipeline";
import * as stepdownRuleActual from "../src/engine/rules/stepdown/rule";
import * as nestedRuleActual from "../src/engine/rules/nested/rule";
import type { RuleContext, Violation } from "../src/engine/rules/shared/rule-context";
import type { PipelineRunOptions } from "../src/engine/pipeline";

import * as sink from "./profile-sink";
import { _profile_parse_content, _profile_read_file, _profile_resolve_files } from "./sentinels-io";
import {
	_profile_build_rule_context,
	_profile_detect_circular_dependencies,
	_profile_pipeline_run,
	_profile_rule_analyze
} from "./sentinels-analysis";

const commonExports = { ...commonActual };

const fileServiceExports = { ...fileServiceActual };

const extractionExports = { ...extractionActual };

const callGraphExports = { ...callGraphActual };

const algorithmsExports = { ...algorithmsActual };

const pipelineExports = { ...pipelineActual };

const stepdownRuleExports = { ...stepdownRuleActual };

const nestedRuleExports = { ...nestedRuleActual };

const OriginalParseContent = commonExports.parseContent;

const OriginalFileService = fileServiceExports.FileService;

const OriginalExtractFunctions = extractionExports.extractFunctions;

const OriginalCallGraphToDependencyMap = callGraphExports.callGraphToDependencyMap;

const OriginalDetectCircularDependencies = algorithmsExports.detectCircularDependencies;

const originalPipeline = pipelineExports.Pipeline;

const OriginalStepdownRule = stepdownRuleExports.stepdownRule;

const OriginalNestedRule = nestedRuleExports.nestedRule;

class _profile_span_FileService extends OriginalFileService {
	async resolveFiles(patterns: string[]) {
		_profile_resolve_files();

		const startNs = sink.beginSpan();

		try {
			return await super.resolveFiles(patterns);
		} finally {
			sink.endSpan("resolve_files", startNs);
		}
	}

	async readFile(filePath: string) {
		_profile_read_file();

		const startNs = sink.beginSpan();

		try {
			return await super.readFile(filePath);
		} finally {
			sink.endSpan("read_file", startNs);
		}
	}
}

function _profile_span_parseContent(content: string, filePath: string) {
	_profile_parse_content();

	const startNs = sink.beginSpan();

	try {
		return OriginalParseContent(content, filePath);
	} finally {
		sink.endSpan("parse_content", startNs);
	}
}

function _profile_span_extractFunctions(sourceFile: ts.SourceFile) {
	_profile_build_rule_context();

	sink.openBoundarySpan("build_rule_context");

	return OriginalExtractFunctions(sourceFile);
}

function _profile_span_callGraphToDependencyMap(
	callGraph: Map<string, Array<{ calledFunction: string }>>
) {
	try {
		return OriginalCallGraphToDependencyMap(callGraph);
	} finally {
		sink.closeBoundarySpan("build_rule_context");
	}
}

function _profile_span_detectCircularDependencies(
	callGraph: Map<string, Array<{ calledFunction: string }>>,
	functionNames: Set<string>
) {
	_profile_detect_circular_dependencies();

	const startNs = sink.beginSpan();

	try {
		return OriginalDetectCircularDependencies(callGraph, functionNames);
	} finally {
		sink.endSpan("detect_circular_dependencies", startNs);
	}
}

async function _profile_span_pipeline_run(options: PipelineRunOptions) {
	_profile_pipeline_run();

	const startNs = sink.beginSpan();

	try {
		return await originalPipeline.run(options);
	} finally {
		sink.endSpan("pipeline.run", startNs);
	}
}

export async function install() {
	sink.installFlushHook();

	await mock.module(specifier("../src/services/file-service-common.ts"), () => ({
		...commonExports,
		parseContent: _profile_span_parseContent
	}));

	await mock.module(specifier("../src/services/FileService.ts"), () => ({
		...fileServiceExports,
		FileService: _profile_span_FileService
	}));

	await mock.module(specifier("../src/engine/graph/function-extraction.ts"), () => ({
		...extractionExports,
		extractFunctions: _profile_span_extractFunctions
	}));

	await mock.module(specifier("../src/engine/graph/ast/call-graph.ts"), () => ({
		...callGraphExports,
		callGraphToDependencyMap: _profile_span_callGraphToDependencyMap
	}));

	await mock.module(specifier("../src/engine/graph/algorithms.ts"), () => ({
		...algorithmsExports,
		detectCircularDependencies: _profile_span_detectCircularDependencies
	}));

	await mock.module(specifier("../src/engine/pipeline.ts"), () => ({
		...pipelineExports,
		Pipeline: {
			...originalPipeline,
			run: _profile_span_pipeline_run
		}
	}));

	await mock.module(specifier("../src/engine/rules/stepdown/rule.ts"), () => ({
		...stepdownRuleExports,
		stepdownRule: wrapRuleAnalyze(OriginalStepdownRule, "stepdown")
	}));

	await mock.module(specifier("../src/engine/rules/nested/rule.ts"), () => ({
		...nestedRuleExports,
		nestedRule: wrapRuleAnalyze(OriginalNestedRule, "nested")
	}));
}

function wrapRuleAnalyze(rule: { analyze(ctx: RuleContext): Violation[] }, variant: string) {
	return {
		...rule,
		analyze(ctx: RuleContext) {
			_profile_rule_analyze();

			const startNs = sink.beginSpan();

			try {
				return rule.analyze(ctx);
			} finally {
				sink.endSpan("rule.analyze", startNs, variant);
			}
		}
	};
}

const specifier = (relativePath: string) => new URL(relativePath, import.meta.url).pathname;
