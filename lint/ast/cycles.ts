export function cyclePairs(edges: ReadonlyMap<string, ReadonlySet<string>>) {
	const pairs = new Set<string>();

	const state = new Map<string, number>();

	for (const name of edges.keys()) {
		if (!state.has(name)) walkCycles(name, edges, state, [], pairs);
	}

	return pairs;
}

export function walkCycles(
	name: string,
	edges: ReadonlyMap<string, ReadonlySet<string>>,
	state: Map<string, number>,
	stack: string[],
	pairs: Set<string>
) {
	state.set(name, 1);

	stack.push(name);

	for (const next of edges.get(name) ?? []) {
		if (state.get(next) === 1) {
			const start = stack.indexOf(next);

			for (let i = start; i < stack.length; i++) {
				const a = stack[i];

				const b = stack[(i + 1) % stack.length];

				if (a !== undefined && b !== undefined) {
					pairs.add(`${a}\0${b}`);

					pairs.add(`${b}\0${a}`);
				}
			}
		} else if (!state.has(next)) {
			walkCycles(next, edges, state, stack, pairs);
		}
	}

	stack.pop();

	state.set(name, 2);
}
