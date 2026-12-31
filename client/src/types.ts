export type UserRole = 'marketing' | 'admissions_advisor';

export interface User {
  id: number;
  email: string;
  name: string;
  role: UserRole;
}

export type CampaignStatus = 'brief' | 'recommended' | 'plan_approved' | 'launched';

export interface CampaignBrief {
  eventType: string;
  program: string;
  title: string;
  dateTime: string;
  audience: string;
  registrationGoal: number;
  paidBudget: number;
}

export interface Campaign extends CampaignBrief {
  id: number;
  status: CampaignStatus;
  createdBy: number;
  createdAt: string;
  updatedAt: string;
  launchedAt: string | null;
}

export type ChannelType =
  | 'meta'
  | 'linkedin'
  | 'google_search'
  | 'retargeting'
  | 'organic'
  | 'email';

export interface Recommendation {
  id: number;
  campaignId: number;
  channel: ChannelType;
  label: string;
  audience: string;
  reason: string;
  budget: number;
  costPerRegistration: number;
  estimatedRegistrations: number;
  selected: boolean;
}

export type AssetKind = 'ad_copy' | 'landing_page' | 'registration_form';

export interface FormField {
  name: string;
  label: string;
  type: 'text' | 'email' | 'tel' | 'select' | 'checkbox';
  required: boolean;
}

export interface AssetContent {
  headline?: string;
  description?: string;
  body?: string;
  cta?: string;
  subheadline?: string;
  highlights?: string[];
  fields?: FormField[];
  [key: string]: unknown;
}

export interface CheckIssue {
  code: string;
  severity: 'error';
  message: string;
  field?: string;
}

export interface Asset {
  id: number;
  campaignId: number;
  recommendationId: number | null;
  channel: ChannelType | null;
  kind: AssetKind;
  title: string;
  content: AssetContent;
  status: 'draft' | 'approved';
  provider: string;
  version: number;
  updatedAt: string;
  approvedAt: string | null;
  approvedBy: number | null;
  issues: CheckIssue[];
}

export interface AuditLog {
  id: number;
  campaign_id: number | null;
  user_id: number;
  user_email: string;
  user_name: string;
  user_role: UserRole;
  action: string;
  details: string;
  created_at: string;
}
