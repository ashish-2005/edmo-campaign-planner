import type { AssetContent, CampaignBrief, ChannelType } from '../types.js';
import type { RecommendationSeed, TextGenerator } from './types.js';
import { TemplateTextGenerator } from './template.js';

/**
 * Optional LLM-backed text generator using any OpenAI-compatible chat completions API.
 * Configured solely via environment variables (never commit keys):
 *   LLM_API_KEY, LLM_BASE_URL (default https://api.openai.com/v1), LLM_MODEL (default gpt-4o-mini)
 */
export class LlmTextGenerator implements TextGenerator {
  readonly name = 'llm';
  private readonly fallback = new TemplateTextGenerator();

  private get apiKey(): string {
    return process.env.LLM_API_KEY ?? '';
  }

  private get baseUrl(): string {
    return (process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
  }

  private get model(): string {
    return process.env.LLM_MODEL ?? 'gpt-4o-mini';
  }

  private async chatJson<T>(systemPrompt: string, userPrompt: string): Promise<T> {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.7,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`LLM request failed with status ${res.status}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data.choices?.[0]?.message?.content;
    if (!raw) throw new Error('Empty LLM response');
    return JSON.parse(raw) as T;
  }

  async generateRecommendations(brief: CampaignBrief): Promise<RecommendationSeed[]> {
    if (!this.apiKey) return this.fallback.generateRecommendations(brief);
    try {
      const result = await this.chatJson<{ recommendations: RecommendationSeed[] }>(
        'You are a higher-ed marketing strategist for Connected University. Return JSON with key "recommendations" containing 4 to 6 channel objects using channels from: meta, linkedin, google_search, retargeting, organic, email.',
        `Brief: ${JSON.stringify(brief)}`
      );
      if (Array.isArray(result.recommendations) && result.recommendations.length >= 4) {
        return result.recommendations.slice(0, 6);
      }
      return this.fallback.generateRecommendations(brief);
    } catch {
      return this.fallback.generateRecommendations(brief);
    }
  }

  async generateAdCopy(
    brief: CampaignBrief,
    channel: ChannelType,
    variation = 1
  ): Promise<AssetContent> {
    if (!this.apiKey) return this.fallback.generateAdCopy(brief, channel, variation);
    try {
      return await this.chatJson<AssetContent>(
        `Write compliant ad copy for Connected University on channel "${channel}". Never promise admission or career outcomes. For google_search, headline max 30 chars and description max 90 chars. Return JSON with keys: headline, description, cta (and optional body for email).`,
        `Brief: ${JSON.stringify(brief)} (variation ${variation})`
      );
    } catch {
      return this.fallback.generateAdCopy(brief, channel, variation);
    }
  }

  async generateLandingPage(brief: CampaignBrief, variation = 1): Promise<AssetContent> {
    if (!this.apiKey) return this.fallback.generateLandingPage(brief, variation);
    try {
      return await this.chatJson<AssetContent>(
        'Write a compliant event landing page for Connected University. Never promise admission or outcomes. Return JSON with keys: headline, subheadline, body, highlights (array of 4 strings), cta.',
        `Brief: ${JSON.stringify(brief)} (variation ${variation})`
      );
    } catch {
      return this.fallback.generateLandingPage(brief, variation);
    }
  }

  async generateRegistrationForm(brief: CampaignBrief): Promise<AssetContent> {
    return this.fallback.generateRegistrationForm(brief);
  }
}
