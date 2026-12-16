// ExpressionStatement-wrapped call: nested decl before logic inside callback
// @ts-ignore
function run(name: string, fn: () => void) { return fn(); }
run("suite", () => {
	function helper() {
		return 42;
	}
	console.log("logic");
});
