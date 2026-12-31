import type { AssetContent, CampaignBrief, ChannelType } from '../types.js';

export interface RecommendationSeed {
  channel: ChannelType;
  label: string;
  audience: string;
  reason: string;
  budget: number;
  costPerRegistration: number;
}

export interface TextGenerator {
  readonly name: string;
  generateRecommendations(brief: CampaignBrief): Promise<RecommendationSeed[]>;
  generateAdCopy(
    brief: CampaignBrief,
    channel: ChannelType,
    variation?: number
  ): Promise<AssetContent>;
  generateLandingPage(brief: CampaignBrief, variation?: number): Promise<AssetContent>;
  generateRegistrationForm(brief: CampaignBrief): Promise<AssetContent>;
}
