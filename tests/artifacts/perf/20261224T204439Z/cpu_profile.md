# CPU Profile — `analyze_self_gate` (Phase 5, primary scenario)

Run ID: `20261224T204439Z` · Tool: `bun --cpu-prof --cpu-prof-interval=100 --cpu-prof-dir=/tmp/opencode/perf/cpu --cpu-prof-md src/cli.ts analyze "src/**/*.ts" ... "test-support/**/*.ts"` (warm cache, Bun 1.5.1, Ryzen 9 7950X).

Source: unmodified `--cpu-prof-md` output (top 60 rows of Hot Functions and top 100 rows of Call Tree retained to keep this artifact small). Raw profile: `cpu.cpuprofile` (1.2 MB); timeDelta-weighted derived rankings and stage windows: `cpu_ranked.json`; interpretation: `CPU_PROFILE.md`.

---
# CPU Profile

| Duration | Samples | Interval | Functions |
|----------|---------|----------|----------|
| 418.3ms | 1501 | 100us | 1786 |

**Top 10:** `(anonymous)` 18.1%, `keys` 11.3%, `anonymous` 6.7%, `createPrinter` 2.0%, `visitForFunctionExtraction` 1.9%, `createBasePropertyAccessExpression` 1.9%, `Function` 1.4%, `repeat` 1.2%, `scanIdentifier` 0.9%, `entries` 0.8%

## Hot Functions (Self Time)

| Self% | Self | Total% | Total | Function | Location |
|------:|-----:|-------:|------:|----------|----------|
| 18.1% | 75.7ms | 18.1% | 75.7ms | `(anonymous)` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js` |
| 11.3% | 47.4ms | 11.3% | 47.4ms | `keys` | `[native code]` |
| 6.7% | 28.0ms | 9.3% | 38.9ms | `anonymous` | `[native code]` |
| 2.0% | 8.3ms | 2.0% | 8.3ms | `createPrinter` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js` |
| 1.9% | 8.3ms | 1.9% | 8.3ms | `visitForFunctionExtraction` | `/home/graff/projects/stepdown-rule/src/engine/graph/function-extraction.ts:14` |
| 1.9% | 8.0ms | 1.9% | 8.0ms | `createBasePropertyAccessExpression` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:26601` |
| 1.4% | 6.1ms | 1.4% | 6.1ms | `Function` | `[native code]` |
| 1.2% | 5.4ms | 1.2% | 5.4ms | `repeat` | `[native code]` |
| 0.9% | 4.0ms | 0.9% | 4.0ms | `scanIdentifier` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:13291` |
| 0.8% | 3.6ms | 0.8% | 3.6ms | `entries` | `[native code]` |
| 0.8% | 3.3ms | 0.8% | 3.3ms | `node:path` | `node:path:2` |
| 0.7% | 2.9ms | 0.9% | 3.8ms | `Callable` | `/home/graff/projects/stepdown-rule/node_modules/@ark/util/out/functions.js:34` |
| 0.7% | 2.9ms | 0.7% | 3.3ms | `(anonymous)` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:183990` |
| 0.6% | 2.5ms | 0.8% | 3.5ms | `scan` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:12808` |
| 0.5% | 2.4ms | 1.2% | 5.3ms | `gatherPossibleChildren` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33112` |
| 0.5% | 2.1ms | 0.5% | 2.1ms | `write` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/shared/compile.js:77` |
| 0.4% | 2.0ms | 0.4% | 2.0ms | `async executeContractRun` | `/home/graff/projects/stepdown-rule/src/file-contract/run/contract-execute.ts` |
| 0.4% | 2.0ms | 7.7% | 32.5ms | `parseVariableDeclarationList` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:38144` |
| 0.4% | 1.8ms | 0.4% | 1.8ms | `NodeObject` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:152480` |
| 0.4% | 1.7ms | 0.4% | 1.7ms | `write` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/shared/compile.js:79` |
| 0.4% | 1.7ms | 0.4% | 1.7ms | `scanIdentifier` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js` |
| 0.4% | 1.7ms | 0.4% | 1.7ms | `getIdentifierToken` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:12744` |
| 0.3% | 1.6ms | 0.3% | 1.6ms | `isNamedDeclaration` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:15058` |
| 0.3% | 1.5ms | 0.3% | 1.5ms | `scan` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js` |
| 0.3% | 1.5ms | 0.4% | 1.7ms | `createNodeArray` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js` |
| 0.3% | 1.5ms | 10.0% | 42.0ms | `visit` | `/home/graff/projects/stepdown-rule/src/engine/graph/ast/call-graph.ts:159` |
| 0.3% | 1.5ms | 0.3% | 1.5ms | `assign` | `[native code]` |
| 0.3% | 1.5ms | 0.5% | 2.1ms | `forEachChildRecursively` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33096` |
| 0.3% | 1.4ms | 0.3% | 1.4ms | `stringify` | `[native code]` |
| 0.3% | 1.4ms | 0.3% | 1.4ms | `replace` | `[native code]` |
| 0.3% | 1.3ms | 0.3% | 1.3ms | `getIdentifierToken` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:12746` |
| 0.3% | 1.2ms | 0.3% | 1.5ms | `finishNode` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:34062` |
| 0.2% | 1.2ms | 0.2% | 1.2ms | `visitForNestedViolations` | `/home/graff/projects/stepdown-rule/src/engine/rules/nested/violation-detector.ts:39` |
| 0.2% | 1.2ms | 0.2% | 1.2ms | `internIdentifier` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:34101` |
| 0.2% | 1.0ms | 27.2% | 114.0ms | `visitForFunctionExtraction` | `/home/graff/projects/stepdown-rule/src/engine/graph/function-extraction.ts:48` |
| 0.2% | 1.0ms | 0.4% | 1.8ms | `parseDelimitedList` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:34718` |
| 0.2% | 1.0ms | 0.2% | 1.0ms | `codePointUnchecked` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js` |
| 0.2% | 983us | 0.3% | 1.4ms | `(anonymous)` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/node.js:148` |
| 0.2% | 950us | 0.2% | 950us | `isParenthesizedArrowFunctionExpressionWorker` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js` |
| 0.2% | 933us | 0.2% | 933us | `(anonymous)` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/node.js:162` |
| 0.2% | 862us | 0.2% | 862us | `includes` | `[native code]` |
| 0.2% | 844us | 0.2% | 844us | `withAlphabetizedKeys` | `/home/graff/projects/stepdown-rule/node_modules/@ark/util/out/records.js:54` |
| 0.1% | 835us | 3.5% | 14.9ms | `map` | `[native code]` |
| 0.1% | 799us | 0.1% | 799us | `createNodeArray` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:25595` |
| 0.1% | 727us | 0.1% | 727us | `Set` | `[native code]` |
| 0.1% | 717us | 0.1% | 717us | `createIdentifier` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:34108` |
| 0.1% | 716us | 0.1% | 716us | `BaseNode` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/node.js:105` |
| 0.1% | 714us | 0.1% | 714us | `releaseUnusedContextId` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:423` |
| 0.1% | 700us | 0.1% | 700us | `gatherPossibleChildren` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33111` |
| 0.1% | 693us | 0.1% | 693us | `copyDataProperties` | `[native code]` |
| 0.1% | 688us | 0.2% | 869us | `#x` | `/home/graff/projects/stepdown-rule/node_modules/glob/dist/esm/index.min.js:2` |
| 0.1% | 688us | 10.7% | 44.8ms | `visitForNestedViolations` | `/home/graff/projects/stepdown-rule/src/engine/rules/nested/violation-detector.ts:57` |
| 0.1% | 685us | 0.1% | 685us | `charCodeUnchecked` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js` |
| 0.1% | 672us | 0.1% | 672us | `TokenOrIdentifierObject` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:152633` |
| 0.1% | 651us | 0.1% | 651us | `compile` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/roots/intersection.js:237` |
| 0.1% | 649us | 0.1% | 649us | `(anonymous)` | `/home/graff/projects/stepdown-rule/node_modules/glob/dist/esm/index.min.js` |
| 0.1% | 637us | 0.1% | 637us | `createIdentifier` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js` |
| 0.1% | 595us | 0.1% | 595us | `unflattenConstraints` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/constraint.js:132` |
| 0.1% | 571us | 0.2% | 903us | `BaseNode` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/node.js:81` |

_... Hot Functions truncated at 60 rows; full table is in the raw `--cpu-prof-md` output._

## Call Tree (Total Time)

| Total% | Total | Self% | Self | Function | Location |
|-------:|------:|------:|-----:|----------|----------|
| 38.2% | 159.7ms | 0.0% | 139us | `parseList` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:34463` |
| 32.0% | 133.7ms | 0.0% | 0us | `(anonymous)` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:201038` |
| 27.2% | 114.0ms | 0.2% | 1.0ms | `visitForFunctionExtraction` | `/home/graff/projects/stepdown-rule/src/engine/graph/function-extraction.ts:48` |
| 25.2% | 105.4ms | 0.1% | 504us | `visitNodes` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:32559` |
| 24.6% | 103.1ms | 0.0% | 194us | `async parseFile` | `/home/graff/projects/stepdown-rule/src/services/FileService.ts:37` |
| 24.4% | 102.2ms | 0.0% | 0us | `parseContent` | `/home/graff/projects/stepdown-rule/src/services/file-service-common.ts:11` |
| 24.4% | 102.0ms | 0.0% | 0us | `createSourceFile` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33155` |
| 24.2% | 101.2ms | 0.1% | 495us | `parseAssignmentExpressionOrHigher` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:36060` |
| 24.1% | 101.0ms | 0.0% | 0us | `parseSourceFile` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33320` |
| 23.6% | 98.7ms | 0.0% | 173us | `parseDelimitedList` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:34724` |
| 23.4% | 98.0ms | 0.0% | 321us | `parseBinaryExpressionOrHigher` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:36392` |
| 23.1% | 96.5ms | 0.0% | 182us | `parseUpdateExpression` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:36554` |
| 21.9% | 91.6ms | 0.0% | 0us | `parseUnaryExpressionOrHigher` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:36470` |
| 20.6% | 86.1ms | 0.0% | 0us | `parseSourceFileWorker` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33493` |
| 18.1% | 75.7ms | 18.1% | 75.7ms | `(anonymous)` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js` |
| 16.9% | 70.9ms | 0.0% | 0us | `parseBlock` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:37356` |
| 15.0% | 62.7ms | 0.0% | 0us | `parseFunctionBlock` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:37387` |
| 12.0% | 50.1ms | 0.0% | 0us | `parseExpression` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:36025` |
| 11.3% | 47.6ms | 0.0% | 0us | `(anonymous)` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:165591` |
| 11.3% | 47.4ms | 11.3% | 47.4ms | `keys` | `[native code]` |
| 11.3% | 47.2ms | 0.0% | 0us | `parseCallExpressionRest` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:37078` |
| 10.9% | 45.6ms | 0.0% | 0us | `parseArgumentList` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:37098` |
| 10.7% | 44.8ms | 0.1% | 688us | `visitForNestedViolations` | `/home/graff/projects/stepdown-rule/src/engine/rules/nested/violation-detector.ts:57` |
| 10.0% | 42.0ms | 0.3% | 1.5ms | `visit` | `/home/graff/projects/stepdown-rule/src/engine/graph/ast/call-graph.ts:159` |
| 9.3% | 38.9ms | 6.7% | 28.0ms | `anonymous` | `[native code]` |
| 9.2% | 38.6ms | 0.0% | 179us | `parseExpressionOrLabeledStatement` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:37606` |
| 9.0% | 37.8ms | 0.0% | 170us | `parseFunctionDeclaration` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:38183` |
| 8.8% | 37.1ms | 0.0% | 0us | `node` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:361` |
| 8.8% | 36.8ms | 0.0% | 313us | `parseLeftHandSideExpressionOrHigher` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:36585` |
| 8.1% | 33.8ms | 0.0% | 0us | `async processOneFile` | `/home/graff/projects/stepdown-rule/src/engine/pipeline.ts:102` |
| 7.9% | 33.1ms | 0.0% | 0us | `parseVariableStatement` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:38156` |
| 7.7% | 32.5ms | 0.4% | 2.0ms | `parseVariableDeclarationList` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:38144` |
| 7.5% | 31.6ms | 0.0% | 167us | `parseMemberExpressionOrHigher` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:36591` |
| 7.1% | 29.8ms | 0.0% | 0us | `parseAssignmentExpressionOrHigher` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:36054` |
| 6.8% | 28.7ms | 0.0% | 0us | `forEachChildInSourceFile` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:32772` |
| 6.5% | 27.1ms | 0.0% | 0us | `parseParenthesizedArrowFunctionExpression` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:36339` |
| 6.4% | 26.9ms | 0.0% | 0us | `parseVariableDeclaration` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:38108` |
| 5.2% | 21.9ms | 0.0% | 354us | `nextTokenWithoutCheck` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33779` |
| 5.1% | 21.4ms | 0.0% | 0us | `analyzeWithRules` | `/home/graff/projects/stepdown-rule/src/engine/analyzer.ts:26` |
| 4.5% | 18.8ms | 0.0% | 0us | `parseNode` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/parse.js:101` |
| 4.4% | 18.5ms | 0.0% | 0us | `parseNode` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/parse.js:87` |
| 4.4% | 18.3ms | 0.0% | 0us | `nextToken` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33789` |
| 4.0% | 17.1ms | 0.0% | 154us | `bound ` | `[native code]` |
| 3.7% | 15.7ms | 0.0% | 0us | `createNode` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/parse.js:170` |
| 3.7% | 15.6ms | 0.0% | 0us | `reduce` | `[native code]` |
| 3.6% | 15.1ms | 0.0% | 0us | `visitForFunctionExtraction` | `/home/graff/projects/stepdown-rule/src/engine/graph/function-extraction.ts:43` |
| 3.5% | 14.9ms | 0.1% | 835us | `map` | `[native code]` |
| 3.5% | 14.6ms | 0.0% | 0us | `extractFunctions` | `/home/graff/projects/stepdown-rule/src/engine/graph/function-extraction.ts:9` |
| 3.5% | 14.6ms | 0.0% | 0us | `buildRuleContext` | `/home/graff/projects/stepdown-rule/src/engine/analyzer.ts:72` |
| 3.4% | 14.6ms | 0.0% | 0us | `export` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:329` |
| 3.4% | 14.4ms | 0.1% | 515us | `flatMorph` | `/home/graff/projects/stepdown-rule/node_modules/@ark/util/out/flatMorph.js:7` |
| 3.4% | 14.2ms | 0.0% | 359us | `parseUnionOrIntersectionType` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:35842` |
| 3.3% | 14.1ms | 0.0% | 0us | `parseObjectLiteralExpression` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:37283` |
| 3.3% | 14.0ms | 0.0% | 0us | `get stripVTControlCharacters` | `node:util:488` |
| 3.2% | 13.5ms | 0.0% | 0us | `precompileReferences` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:49` |
| 2.9% | 12.3ms | 0.0% | 339us | `BaseRoot` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/roots/root.js:15` |
| 2.8% | 11.7ms | 0.0% | 0us | `maybeResolve` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:277` |
| 2.7% | 11.5ms | 0.0% | 162us | `analyzeWithRules` | `/home/graff/projects/stepdown-rule/src/engine/analyzer.ts:30` |
| 2.7% | 11.4ms | 0.0% | 371us | `parseExpected` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33864` |
| 2.7% | 11.3ms | 0.0% | 191us | `bindReference` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:228` |
| 2.6% | 11.0ms | 0.0% | 0us | `parseMemberExpressionRest` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:37003` |
| 2.6% | 10.9ms | 0.0% | 0us | `bindPrecompilation` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:26` |
| 2.5% | 10.4ms | 0.0% | 0us | `export` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:340` |
| 2.4% | 10.2ms | 0.0% | 0us | `export` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:342` |
| 2.4% | 10.0ms | 0.0% | 0us | `parseOwnDefinitionFormat` | `/home/graff/projects/stepdown-rule/node_modules/arktype/out/scope.js:74` |
| 2.3% | 9.9ms | 0.0% | 331us | `parseCallExpressionRest` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:37058` |
| 2.3% | 9.8ms | 0.0% | 184us | `speculationHelper` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33826` |
| 2.3% | 9.7ms | 0.0% | 181us | `scan` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:13241` |
| 2.2% | 9.4ms | 0.1% | 547us | `speculationHelper` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:14538` |
| 2.1% | 9.1ms | 0.0% | 176us | `parsePropertyAccessExpressionRest` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:36961` |
| 2.1% | 9.0ms | 0.0% | 0us | `(module)` | `/home/graff/projects/stepdown-rule/node_modules/arktype/out/keywords/keywords.js:17` |
| 2.1% | 8.8ms | 0.0% | 0us | `findNestedFunctionViolations` | `/home/graff/projects/stepdown-rule/src/engine/rules/nested/violation-detector.ts:27` |
| 2.1% | 8.8ms | 0.0% | 0us | `UnionNode` | `[native code]` |
| 2.1% | 8.8ms | 0.0% | 408us | `forEachChildInPropertyAccessExpression` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:32711` |
| 2.0% | 8.7ms | 0.0% | 371us | `forEachChildInCallOrNewExpression` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33025` |
| 2.0% | 8.5ms | 0.0% | 0us | `createPropertyAccessExpression` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:26605` |
| 2.0% | 8.5ms | 0.0% | 166us | `finalize` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:397` |
| 2.0% | 8.5ms | 0.0% | 0us | `(module)` | `/home/graff/projects/stepdown-rule/src/engine/rules/nested/block-transform.ts:5` |
| 2.0% | 8.3ms | 0.0% | 0us | `fixupParentReferences` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33614` |
| 2.0% | 8.3ms | 0.0% | 0us | `parseSourceFileWorker` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:33510` |
| 2.0% | 8.3ms | 0.0% | 0us | `setParentRecursive` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:23078` |
| 2.0% | 8.3ms | 2.0% | 8.3ms | `createPrinter` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js` |
| 2.0% | 8.3ms | 0.0% | 0us | `scope` | `/home/graff/projects/stepdown-rule/node_modules/arktype/out/scope.js:100` |
| 2.0% | 8.3ms | 0.0% | 0us | `InternalScope` | `[native code]` |
| 1.9% | 8.3ms | 1.9% | 8.3ms | `visitForFunctionExtraction` | `/home/graff/projects/stepdown-rule/src/engine/graph/function-extraction.ts:14` |
| 1.9% | 8.1ms | 0.0% | 160us | `module` | `/home/graff/projects/stepdown-rule/node_modules/arktype/out/scope.js:101` |
| 1.9% | 8.0ms | 0.0% | 313us | `(anonymous)` | `/home/graff/projects/stepdown-rule/node_modules/glob/dist/esm/index.min.js:2` |
| 1.9% | 8.0ms | 0.0% | 0us | `parseType` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:35944` |
| 1.9% | 8.0ms | 1.9% | 8.0ms | `createBasePropertyAccessExpression` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:26601` |
| 1.8% | 7.7ms | 0.0% | 0us | `parse` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:369` |
| 1.8% | 7.7ms | 0.0% | 0us | `BaseScope` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:132` |
| 1.7% | 7.2ms | 0.0% | 0us | `(anonymous)` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:134` |
| 1.6% | 6.9ms | 0.0% | 0us | `GenericRoot` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/generic.js:40` |
| 1.6% | 6.7ms | 0.0% | 344us | `BaseNode` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/node.js:26` |
| 1.5% | 6.5ms | 0.0% | 0us | `async walk` | `/home/graff/projects/stepdown-rule/node_modules/glob/dist/esm/index.min.js:2` |
| 1.5% | 6.5ms | 0.0% | 0us | `parseReturnStatement` | `/home/graff/projects/stepdown-rule/node_modules/typescript/lib/typescript.js:37494` |
| 1.5% | 6.3ms | 0.0% | 0us | `schema` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/scope.js:182` |
| 1.5% | 6.3ms | 0.0% | 0us | `compile` | `/home/graff/projects/stepdown-rule/node_modules/@ark/schema/out/shared/compile.js:83` |
| 1.5% | 6.3ms | 0.0% | 151us | `DynamicFunction` | `/home/graff/projects/stepdown-rule/node_modules/@ark/util/out/functions.js:21` |

_... Call Tree truncated at 100 rows; remaining Call Tree rows (1791 lines total), per-function caller/callee details (15836 lines), and file table (89 lines) are omitted for size._
