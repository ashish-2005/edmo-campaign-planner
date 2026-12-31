import axios from 'axios';
import type {
  Asset,
  AssetContent,
  AuditLog,
  Campaign,
  CampaignBrief,
  Recommendation,
  User,
} from './types';

const TOKEN_KEY = 'edmo_token';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function setAuthToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export async function login(email: string, password: string) {
  const { data } = await api.post<{ token: string; user: User }>('/auth/login', {
    email,
    password,
  });
  setAuthToken(data.token);
  return data;
}

export async function fetchMe() {
  const { data } = await api.get<{ user: User; generator: string }>('/auth/me');
  return data;
}

export async function listCampaigns() {
  const { data } = await api.get<{ campaigns: Campaign[] }>('/campaigns');
  return data.campaigns;
}

export async function getCampaign(id: number) {
  const { data } = await api.get<{
    campaign: Campaign;
    recommendations: Recommendation[];
    assets: Asset[];
    auditLogs: AuditLog[];
  }>(`/campaigns/${id}`);
  return data;
}

export async function createCampaign(brief: CampaignBrief) {
  const { data } = await api.post<{ campaign: Campaign }>('/campaigns', brief);
  return data.campaign;
}

export async function generateRecommendations(campaignId: number) {
  const { data } = await api.post<{ recommendations: Recommendation[]; provider: string }>(
    `/campaigns/${campaignId}/recommendations/generate`
  );
  return data;
}

export async function updateRecommendation(
  campaignId: number,
  recId: number,
  payload: Partial<Pick<Recommendation, 'budget' | 'selected' | 'costPerRegistration'>>
) {
  const { data } = await api.patch<{ recommendation: Recommendation }>(
    `/campaigns/${campaignId}/recommendations/${recId}`,
    payload
  );
  return data.recommendation;
}

export async function approvePlan(campaignId: number) {
  const { data } = await api.post<{ assets: Asset[] }>(`/campaigns/${campaignId}/approve-plan`);
  return data.assets;
}

export async function updateAsset(
  campaignId: number,
  assetId: number,
  payload: { title?: string; content: AssetContent }
) {
  const { data } = await api.patch<{ asset: Asset }>(
    `/campaigns/${campaignId}/assets/${assetId}`,
    payload
  );
  return data.asset;
}

export async function regenerateAsset(campaignId: number, assetId: number) {
  const { data } = await api.post<{ asset: Asset }>(
    `/campaigns/${campaignId}/assets/${assetId}/regenerate`
  );
  return data.asset;
}

export async function approveAsset(campaignId: number, assetId: number) {
  const { data } = await api.post<{ asset: Asset }>(
    `/campaigns/${campaignId}/assets/${assetId}/approve`
  );
  return data.asset;
}

export async function launchCampaign(campaignId: number) {
  const { data } = await api.post<{ campaign: Campaign; launchedAssets: Asset[] }>(
    `/campaigns/${campaignId}/launch`
  );
  return data;
}

export async function fetchAuditLogs() {
  const { data } = await api.get<{ auditLogs: AuditLog[] }>('/audit-logs');
  return data.auditLogs;
}
