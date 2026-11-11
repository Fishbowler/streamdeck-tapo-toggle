import { execFile } from "node:child_process";
import { accessSync, constants, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { Command } from "./controller";

/**
 * Finds plug.sh in the repo this plugin was built from. The plugin is
 * installed with `streamdeck link`, so Stream Deck's copy is a symlink back
 * into the repo; resolving it gives
 *   <repo>/streamdeck-plugin/<uuid>.sdPlugin/bin/plugin.js
 * and plug.sh is three levels up from bin/. A packed .streamDeckPlugin is a
 * real copy elsewhere, so this (deliberately) only works when linked.
 */
export function locatePlugScript(moduleUrl: string): string {
	const binDir = path.dirname(realpathSync(fileURLToPath(moduleUrl)));
	return path.resolve(binDir, "..", "..", "..", "plug.sh");
}

/** Kill plug.sh if it hangs (kasa's own timeout is 5s per request). */
const TIMEOUT_MS = 15_000;

let plugScript: string | undefined;

/** Resolves and checks the plug.sh path once, with an error that says what to do if it's missing. */
function plugScriptPath(): string {
	if (plugScript) return plugScript;
	const candidate = locatePlugScript(import.meta.url);
	try {
		accessSync(candidate, constants.X_OK);
	} catch {
		throw new Error(
			`plug.sh not found or not executable at ${candidate}. ` +
				"Install the plugin with `streamdeck link` from the repo (a packed .streamDeckPlugin can't find plug.sh).",
		);
	}
	return (plugScript = candidate);
}

/** Runs `plug.sh <command>` and resolves to "on" or "off". Rejects on non-zero exit, timeout or unexpected output. */
export function runPlug(command: Command): Promise<"on" | "off"> {
	return new Promise((resolve, reject) => {
		let script: string;
		try {
			script = plugScriptPath();
		} catch (error) {
			reject(error);
			return;
		}
		execFile(script, [command], { timeout: TIMEOUT_MS }, (error, stdout, stderr) => {
			if (error) {
				const detail = stderr.trim() || error.message;
				reject(new Error(error.killed ? `timed out after ${TIMEOUT_MS}ms` : detail));
				return;
			}
			const out = stdout.trim();
			if (out === "on" || out === "off") resolve(out);
			else reject(new Error(`unexpected output from plug.sh: ${JSON.stringify(out)}`));
		});
	});
}
