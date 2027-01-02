import { basename } from "node:path";
import { extension } from "degoog";
import { aliases, asksForSpeed, configure, currentOptions, DESCRIPTION, isConfigured, NAME, readPhrases, settingsSchema, trigger, VERSION } from "./speedtest.ts";
import Speedtest from "./speedtest.client.jsx";

const folder = basename(import.meta.dirname).toLowerCase();

const Card = ({ startsItself = false }) => <Speedtest {...currentOptions()} version={VERSION} startsItself={startsItself} />;

export default extension({
  // degoog gave the old card this id, and saved settings are kept under it.
  id: folder.endsWith("-slot") ? folder : `${folder}-slot`,
  name: NAME,
  description: DESCRIPTION,
  isClientExposed: true,
  settingsSchema,
  init: readPhrases,
  configure,
  slot: {
    position: "at-a-glance",
    supportsNojs: false,
    trigger: asksForSpeed,
    execute: () => <Card />,
  },
  command: {
    trigger,
    aliases,
    isConfigured,
    supportsNojs: false,
    // `!speed` asks for a test outright, so it starts on its own. A plain search such as "speed test" may only be
    // looking for information, so its card waits for Start.
    execute: () => ({ title: "", html: <Card startsItself /> }),
  },
});
