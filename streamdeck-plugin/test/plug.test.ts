import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import { locatePlugScript } from "../src/plug.ts";

test("finds plug.sh in the repo through the streamdeck link symlink", () => {
	const root = realpathSync(mkdtempSync(path.join(tmpdir(), "tapo-locate-")));
	try {
		// <repo>/streamdeck-plugin/<uuid>.sdPlugin/bin/plugin.js, plus <repo>/plug.sh
		const repo = path.join(root, "repo");
		const sdPlugin = path.join(repo, "streamdeck-plugin", "x.sdPlugin");
		mkdirSync(path.join(sdPlugin, "bin"), { recursive: true });
		writeFileSync(path.join(sdPlugin, "bin", "plugin.js"), "");
		writeFileSync(path.join(repo, "plug.sh"), "");

		// Stream Deck's Plugins folder holds a symlink to the .sdPlugin folder.
		const plugins = path.join(root, "Plugins");
		mkdirSync(plugins);
		symlinkSync(sdPlugin, path.join(plugins, "x.sdPlugin"));

		const viaLink = pathToFileURL(path.join(plugins, "x.sdPlugin", "bin", "plugin.js")).href;
		assert.equal(locatePlugScript(viaLink), path.join(repo, "plug.sh"));
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
