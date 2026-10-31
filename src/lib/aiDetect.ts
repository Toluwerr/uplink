// Which AI is talking? Detection from User-Agent first, then model id prefixes.
// UA beats model; unknown UAs fall back to model hints; default is generic.

export type AiIdentity = {
  ai: string;
  label: string;
};

const UA_RULES: Array<[RegExp, AiIdentity]> = [
  [/claude-cli|claude[\s_-]?code/i, { ai: "claude", label: "Claude" }],
  [/z-ai-cli|zai-cli|z\.ai/i, { ai: "glm", label: "GLM" }],
  [/gemini-cli|gemini/i, { ai: "gemini", label: "Gemini" }],
  [/codex|openai[\s_-]?codex/i, { ai: "openai", label: "OpenAI" }],
  [/grok-cli|grok/i, { ai: "grok", label: "Grok" }],
  [/cursor/i, { ai: "cursor", label: "Cursor" }],
  [/copilot/i, { ai: "copilot", label: "Copilot" }],
  [/windsurf/i, { ai: "windsurf", label: "Windsurf" }],
  [/aider/i, { ai: "aider", label: "Aider" }],
];

const MODEL_RULES: Array<[RegExp, AiIdentity]> = [
  [/^claude/i, { ai: "claude", label: "Claude" }],
  [/^glm|^chatglm|^z-ai/i, { ai: "glm", label: "GLM" }],
  [/^gpt|^o[1-4]|^chatgpt/i, { ai: "openai", label: "OpenAI" }],
  [/^codex/i, { ai: "openai", label: "OpenAI" }],
  [/^gemini/i, { ai: "gemini", label: "Gemini" }],
  [/^grok/i, { ai: "grok", label: "Grok" }],
  [/^deepseek/i, { ai: "deepseek", label: "DeepSeek" }],
  [/^qwen/i, { ai: "qwen", label: "Qwen" }],
  [/^kimi/i, { ai: "kimi", label: "Kimi" }],
  [/^mistral/i, { ai: "mistral", label: "Mistral" }],
  [/^cursor/i, { ai: "cursor", label: "Cursor" }],
  [/^copilot/i, { ai: "copilot", label: "Copilot" }],
  [/^windsurf/i, { ai: "windsurf", label: "Windsurf" }],
  [/^aider/i, { ai: "aider", label: "Aider" }],
];

export function detectAi(userAgent: string | null, model: string | null): AiIdentity {
  const ua = (userAgent || "").trim();
  for (const [re, id] of UA_RULES) {
    if (re.test(ua)) return id;
  }
  const m = (model || "").trim();
  if (m.length > 0) {
    for (const [re, id] of MODEL_RULES) {
      if (re.test(m)) return id;
    }
  }
  return { ai: "generic", label: "Agent" };
}
