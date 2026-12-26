import { describe, expect, test } from "bun:test";
import {
	createRuns,
	installDoctorInProcessHooks,
	setMtime,
} from "../test-support/doctor-in-process.harness.test";

installDoctorInProcessHooks();
import { readdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { gcRuns } from "../src/doctor/fixers";

describe("gcRuns", () => {
	test("no runs dir is not a refusal", async () => {
		expect((await gcRuns("2020-01-01", true))).toEqual({ removed: [], refused: false });
	});

	test("missing yes or an invalid date refuses", async () => {
		createRuns(["old"]);
		expect((await gcRuns("2999-01-01", false))).toEqual({ removed: [], refused: true });
		expect((await gcRuns("not-a-date", true))).toEqual({ removed: [], refused: true });
	});

	test("dry-run lists old runs without deleting them", async () => {
		const runsDir = createRuns(["old"]);
		setMtime(join(runsDir, "old"), "2001-01-01T00:00:00Z");
		expect((await gcRuns("2020-01-01", true, true))).toEqual({ removed: ["old"], refused: false });
		expect(readdirSync(runsDir)).toEqual(["old"]);
	});

	test("unreadable run entries are skipped", async () => {
		const runsDir = createRuns(["old"]);
		symlinkSync("missing-target", join(runsDir, "broken"));
		expect((await gcRuns("2020-01-01", true))).toEqual({ removed: [], refused: false });
		expect(readdirSync(runsDir).sort()).toEqual(["broken", "old"]);
	});

	test("real run deletes only runs older than the cutoff", async () => {
		const runsDir = createRuns(["old", "new"]);
		setMtime(join(runsDir, "old"), "2001-01-01T00:00:00Z");
		setMtime(join(runsDir, "new"), "2999-01-01T00:00:00Z");
		const res = (await gcRuns("2020-01-01", true));
		expect(res.refused).toBe(false);
		expect(res.removed).toEqual(["old"]);
		expect(readdirSync(runsDir)).toEqual(["new"]);
	});
});
