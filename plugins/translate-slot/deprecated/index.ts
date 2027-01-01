import { SETTINGS_SCHEMA, load, configure, asksToTranslate, translateSearch, answerTranslate, answerSpeech } from "../translator.ts";

let template = "";
export const slot = {
  id: "translate",
  name: "Translate",
  description: "Translate text with no-key server-side providers and natural language query matching.",
  isClientExposed: false,
  position: "above-results",
  settingsSchema: SETTINGS_SCHEMA,

  async init(ctx) {
    template = ctx?.template || "";
    if (!template && typeof ctx?.readFile === "function") template = await ctx.readFile("template.html");
    await load(ctx);
  },

  configure,

  trigger: asksToTranslate,

  async execute(query, context) {
    if (context?.tab && context.tab !== "all") return { html: "" };
    return { title: "", html: renderCard(await translateSearch(query, context)) };
  },
};

export const slotPlugin = slot;

export default slot;

export const routes = [
  { method: "post", path: "translate", rateLimit: true, handler: answerTranslate },
  { method: "get", path: "tts", rateLimit: true, handler: answerSpeech },
];

const STATUS_WORDS = { disabled: "providerDisabled", failed: "translationUnavailable", available: "ready" };

function renderCard(view) {
  const { text, output, source, target, provider, providers, status } = view;
  return fillTemplate(template || fallbackTemplate(), {
    // With an answer there is a short version; an empty translator shows whole.
    compact_attribute: output ? 'data-compact-label="{{ t:plugin-translate-slot.compactMore }}"' : 'data-compact="answer"',
    source_text: esc(text),
    translated_text: esc(output),
    source_romanized: esc(view.textRomanized),
    target_romanized: esc(view.outputRomanized),
    source_options: renderOptions(view.sources.map(({ code, name }) => [code, name || t("autoDetect")]), source),
    target_options: renderOptions(view.targets.map(({ code, name }) => [code, name]), target),
    provider_options: renderOptions(providers.map(({ id, name }) => [id, name]), provider),
    provider_status: STATUS_WORDS[status] ? t(STATUS_WORDS[status]) : esc(providers.find(({ id }) => id === provider).name),
    provider_state: esc(status),
    detected_source: esc(view.detected),
  });
}

const renderOptions = (options, chosen) => options
  .map(([value, label]) => `<option value="${esc(value)}"${value === chosen ? " selected" : ""}>${esc(label)}</option>`)
  .join("");

function fillTemplate(html, values) {
  return Object.entries(values).reduce(
    (output, [key, value]) => output.replaceAll(`{{${key}}}`, String(value)),
    html,
  );
}

function fallbackTemplate() {
  return `<div class="trc-card" data-trc-card data-detected-source="{{detected_source}}">
    <div class="trc-toolbar">
      <div class="trc-title">{{ t:plugin-translate-slot.translate }}</div>
      <label class="trc-provider-field"><span class="trc-label">{{ t:plugin-translate-slot.provider }}</span><select class="trc-provider-select">{{provider_options}}</select></label>
    </div>
    <div class="trc-status" data-status="{{provider_state}}">{{provider_status}}</div>
    <div class="trc-language-row">
      <label class="trc-field"><span class="trc-label">{{ t:plugin-translate-slot.from }}</span><select class="trc-source-select">{{source_options}}</select></label>
      <label class="trc-field"><span class="trc-label">{{ t:plugin-translate-slot.to }}</span><select class="trc-target-select">{{target_options}}</select></label>
    </div>
    <div class="trc-text-grid">
      <div class="trc-pane"><span class="trc-label">{{ t:plugin-translate-slot.source }}</span><textarea class="trc-source-input">{{source_text}}</textarea><span class="trc-romanization trc-source-romanization">{{source_romanized}}</span><span class="trc-pane-actions"><button class="trc-icon-button trc-audio-button" type="button" data-trc-speak="source" aria-label="{{ t:plugin-translate-slot.audioSource }}">{{ t:plugin-translate-slot.audioSource }}</button></span></div>
      <div class="trc-pane"><span class="trc-label">{{ t:plugin-translate-slot.translation }}</span><textarea class="trc-output" readonly>{{translated_text}}</textarea><span class="trc-romanization trc-target-romanization">{{target_romanized}}</span><span class="trc-pane-actions"><button class="trc-icon-button trc-copy-button" type="button" aria-label="{{ t:plugin-translate-slot.copyTranslation }}">{{ t:plugin-translate-slot.copyTranslation }}</button><button class="trc-icon-button trc-audio-button" type="button" data-trc-speak="target" aria-label="{{ t:plugin-translate-slot.audioTarget }}">{{ t:plugin-translate-slot.audioTarget }}</button></span></div>
    </div>
  </div>`;
}

function t(key) {
  return `{{ t:plugin-translate-slot.${key} }}`;
}

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
