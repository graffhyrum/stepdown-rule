import { beforeAll, test } from "bun:test";
import { registerDefaultRules } from "../src/engine/rules/shared/register-default-rules";
import { clear } from "../src/engine/registry";
import { ACTIONABLE_VIOLATION_TYPES, getViolationFixture } from "../src/engine/rules/shared/violation-coverage";
import { assertFixReducesViolations, fixConfig } from "../test-support/verification.test-utils";

beforeAll(() => {
	clear();
	registerDefaultRules();
});

test("uj1: each actionable violation type has fix coverage", () => {
	for (const violationType of ACTIONABLE_VIOLATION_TYPES) {
		const fixture = getViolationFixture(violationType);
		assertFixReducesViolations(fixture, fixConfig, violationType);
	}
});
