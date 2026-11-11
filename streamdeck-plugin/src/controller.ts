// Plug state and command scheduling, kept free of Stream Deck imports so it
// can be unit-tested with a fake runner (see test/controller.test.ts).
//
// Note: written to run under Node's type stripping too, so avoid TS-only
// runtime syntax (parameter properties, enums, namespaces).

export type PlugState = "on" | "off" | "unknown";
export type Command = "status" | "toggle";
/** Runs a plug.sh command and resolves to the resulting state; rejects on any failure. */
export type Runner = (command: Command) => Promise<"on" | "off">;
export type ToggleResult = "ok" | "failed" | "busy";

type Timers = {
	setInterval: (fn: () => void, ms: number) => unknown;
	clearInterval: (handle: unknown) => void;
};

export class PlugController {
	#run: Runner;
	#pollMs: number;
	#timers: Timers;
	#log: (message: string) => void;

	#state: PlugState = "unknown";
	#listeners = new Set<(state: PlugState) => void>();

	// Commands run one at a time, in order.
	#queue: Promise<unknown> = Promise.resolve();
	#refreshPending = false;
	#togglePending = false;

	#visibleKeys = 0;
	#timer: unknown;

	constructor(
		run: Runner,
		options: { pollMs?: number; timers?: Timers; log?: (message: string) => void } = {},
	) {
		this.#run = run;
		this.#pollMs = options.pollMs ?? 60_000;
		this.#timers = options.timers ?? {
			setInterval: (fn, ms) => setInterval(fn, ms),
			clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
		};
		this.#log = options.log ?? (() => {});
	}

	get state(): PlugState {
		return this.#state;
	}

	/** Subscribes to state updates (fired after every command, even if unchanged). Returns an unsubscribe function. */
	onChange(listener: (state: PlugState) => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	/** Queries the plug. Skipped if a refresh or toggle is already queued, since either will report fresh state. */
	refresh(): Promise<void> {
		if (this.#refreshPending || this.#togglePending) return Promise.resolve();
		this.#refreshPending = true;
		return this.#enqueue(async () => {
			try {
				this.#set(await this.#run("status"));
			} catch (error) {
				this.#log(`status failed: ${errorMessage(error)}`);
				this.#set("unknown");
			} finally {
				this.#refreshPending = false;
			}
		});
	}

	/**
	 * Toggles the plug and sets state from the plug's reply. Presses while a
	 * toggle is already queued are ignored (debounces double presses). On
	 * failure the state becomes unknown, since the toggle may or may not have
	 * happened, and a follow-up refresh is queued to find out.
	 */
	toggle(): Promise<ToggleResult> {
		if (this.#togglePending) return Promise.resolve("busy");
		this.#togglePending = true;
		return this.#enqueue(async (): Promise<ToggleResult> => {
			try {
				this.#set(await this.#run("toggle"));
				return "ok";
			} catch (error) {
				this.#log(`toggle failed: ${errorMessage(error)}`);
				this.#set("unknown");
				return "failed";
			} finally {
				this.#togglePending = false;
			}
		}).then((result) => {
			if (result === "failed") void this.refresh();
			return result;
		});
	}

	/** Call when a key becomes visible: starts polling with the first key, and refreshes. */
	keyAppeared(): void {
		this.#visibleKeys++;
		if (this.#visibleKeys === 1) {
			this.#timer = this.#timers.setInterval(() => void this.refresh(), this.#pollMs);
		}
		void this.refresh();
	}

	/** Call when a key is hidden: stops polling once no keys are visible. */
	keyDisappeared(): void {
		this.#visibleKeys = Math.max(0, this.#visibleKeys - 1);
		if (this.#visibleKeys === 0 && this.#timer !== undefined) {
			this.#timers.clearInterval(this.#timer);
			this.#timer = undefined;
		}
	}

	#enqueue<T>(task: () => Promise<T>): Promise<T> {
		const result = this.#queue.then(task);
		this.#queue = result.catch(() => {});
		return result;
	}

	#set(state: PlugState): void {
		this.#state = state;
		for (const listener of this.#listeners) listener(state);
	}
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
