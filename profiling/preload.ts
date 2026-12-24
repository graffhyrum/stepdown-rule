if (process.env.STEPDOWN_PROFILE === "1") {
	const { install } = await import("./install");

	await install();
}

export {};
