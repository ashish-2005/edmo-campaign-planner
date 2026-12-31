import { LlmTextGenerator } from './llm.js';
import { TemplateTextGenerator } from './template.js';
import type { TextGenerator } from './types.js';

export type { TextGenerator, RecommendationSeed } from './types.js';

export function createTextGenerator(): TextGenerator {
  if (process.env.LLM_API_KEY && process.env.LLM_API_KEY.trim().length > 0) {
    return new LlmTextGenerator();
  }
  return new TemplateTextGenerator();
}
