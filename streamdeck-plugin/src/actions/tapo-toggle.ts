import streamDeck, {
	action,
	type KeyAction,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { PlugController } from "../controller";
import { runPlug } from "../plug";

// Manifest state 0 is "off", state 1 is "on". Unknown is shown by overriding
// the image (setImage only applies if the user hasn't set a custom image).
/** The action has no per-key settings. */
type Settings = Record<string, never>;

const UNKNOWN_IMAGE = "imgs/actions/toggle/unknown.svg";

const controller = new PlugController(runPlug, {
	pollMs: 60_000,
	log: (message) => streamDeck.logger.warn(message),
});

/**
 * Two-state key showing the plug's state; pressing it toggles the plug.
 * Automatic state flipping is disabled in the manifest so the key only
 * changes once the plug confirms.
 */
@action({ UUID: "net.fishbowler.tapo-toggler.toggle" })
export class TapoToggle extends SingletonAction<Settings> {
	constructor() {
		super();
		controller.onChange(() => this.#renderAll());
	}

	override async onWillAppear(ev: WillAppearEvent<Settings>): Promise<void> {
		if (ev.action.isKey()) await render(ev.action);
		controller.keyAppeared();
	}

	override onWillDisappear(_ev: WillDisappearEvent<Settings>): void {
		controller.keyDisappeared();
	}

	override async onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
		const result = await controller.toggle();
		if (result === "failed") await ev.action.showAlert();
	}

	#renderAll(): void {
		this.actions.forEach((a) => {
			if (a.isKey()) void render(a);
		});
	}
}

async function render(key: KeyAction<Settings>): Promise<void> {
	const state = controller.state;
	if (state === "unknown") {
		await key.setImage(UNKNOWN_IMAGE);
	} else {
		await key.setImage(); // back to the manifest image for the state
		await key.setState(state === "on" ? 1 : 0);
	}
}
