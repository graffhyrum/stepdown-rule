// Module-scope caller: an entry block at the bottom calls top-level functions
// declared above it. The synthetic <module> caller must be detected and the
// entry block hoisted above both callees by the fixer.

type Options = { verbose: boolean };

function config(argv: string[]): Options {
	return { verbose: argv.includes("--verbose") };
}

async function main(options: Options): Promise<void> {
	console.log(options.verbose);
}

if (import.meta.main) {
	const options = config(process.argv.slice(2));
	await main(options);
}
