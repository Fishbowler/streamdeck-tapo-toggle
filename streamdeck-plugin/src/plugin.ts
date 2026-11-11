import streamDeck from "@elgato/streamdeck";

import { TapoToggle } from "./actions/tapo-toggle";

streamDeck.logger.setLevel("info");
streamDeck.actions.registerAction(new TapoToggle());
streamDeck.connect();
