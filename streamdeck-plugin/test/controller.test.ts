import assert from "node:assert/strict";
import { test } from "node:test";

import { type Command, PlugController } from "../src/controller.ts";

/** A runner whose calls stay pending until the test resolves or rejects them. */
function fakeRunner() {
	const calls: { command: Command; resolve: (s: "on" | "off") => void; reject: (e: Error) => void }[] = [];
	const run = (command: Command) =>
		new Promise<"on" | "off">((resolve, reject) => calls.push({ command, resolve, reject }));
	return { run, calls };
}

function fakeTimers() {
	const t = {
		active: false,
		tick: () => {},
		setInterval: (fn: () => void) => {
			t.active = true;
			t.tick = fn;
			return 1;
		},
		clearInterval: () => {
			t.active = false;
		},
	};
	return t;
}

const flush = () => new Promise((r) => setImmediate(r));

test("starts unknown and takes state from a refresh", async () => {
	const { run, calls } = fakeRunner();
	const c = new PlugController(run);
	assert.equal(c.state, "unknown");
	const done = c.refresh();
	await flush();
	calls[0].resolve("on");
	await done;
	assert.equal(c.state, "on");
});

test("failed refresh means unknown, never off", async () => {
	const { run, calls } = fakeRunner();
	const c = new PlugController(run);
	const first = c.refresh();
	await flush();
	calls[0].resolve("on");
	await first;
	const second = c.refresh();
	await flush();
	calls[1].reject(new Error("timeout"));
	await second;
	assert.equal(c.state, "unknown");
});

test("toggle sets state from the plug's reply", async () => {
	const { run, calls } = fakeRunner();
	const c = new PlugController(run);
	const p = c.toggle();
	await flush();
	assert.equal(calls[0].command, "toggle");
	calls[0].resolve("off");
	assert.equal(await p, "ok");
	assert.equal(c.state, "off");
});

test("second press while a toggle is pending is ignored", async () => {
	const { run, calls } = fakeRunner();
	const c = new PlugController(run);
	const first = c.toggle();
	assert.equal(await c.toggle(), "busy");
	await flush();
	assert.equal(calls.length, 1);
	calls[0].resolve("on");
	await first;
});

test("press during a refresh waits for it, then toggles", async () => {
	const { run, calls } = fakeRunner();
	const c = new PlugController(run);
	const refresh = c.refresh();
	const toggle = c.toggle();
	await flush();
	assert.deepEqual(calls.map((x) => x.command), ["status"]);
	calls[0].resolve("off");
	await refresh;
	await flush();
	assert.deepEqual(calls.map((x) => x.command), ["status", "toggle"]);
	calls[1].resolve("on");
	assert.equal(await toggle, "ok");
	assert.equal(c.state, "on");
});

test("refresh is skipped while a toggle is queued", async () => {
	const { run, calls } = fakeRunner();
	const c = new PlugController(run);
	const toggle = c.toggle();
	await c.refresh();
	await flush();
	assert.equal(calls.length, 1);
	calls[0].resolve("on");
	await toggle;
});

test("failed toggle goes unknown and queues a recovery refresh", async () => {
	const { run, calls } = fakeRunner();
	const c = new PlugController(run);
	const p = c.toggle();
	await flush();
	calls[0].reject(new Error("unreachable"));
	assert.equal(await p, "failed");
	assert.equal(c.state, "unknown");
	await flush();
	assert.equal(calls[1]?.command, "status");
	calls[1].resolve("off");
	await flush();
	assert.equal(c.state, "off");
});

test("listeners fire on every update", async () => {
	const { run, calls } = fakeRunner();
	const c = new PlugController(run);
	const seen: string[] = [];
	c.onChange((s) => seen.push(s));
	const a = c.refresh();
	await flush();
	calls[0].resolve("on");
	await a;
	const b = c.refresh();
	await flush();
	calls[1].resolve("on");
	await b;
	assert.deepEqual(seen, ["on", "on"]);
});

test("polls only while at least one key is visible", async () => {
	const { run, calls } = fakeRunner();
	const timers = fakeTimers();
	const c = new PlugController(run, { timers });
	c.keyAppeared();
	c.keyAppeared();
	assert.equal(timers.active, true);
	await flush();
	assert.equal(calls.length, 1, "appear refreshes once; second appear is deduped");
	calls[0].resolve("on");
	await flush();
	timers.tick();
	await flush();
	assert.equal(calls.length, 2, "interval tick refreshes");
	calls[1].resolve("on");
	c.keyDisappeared();
	assert.equal(timers.active, true);
	c.keyDisappeared();
	assert.equal(timers.active, false);
});
