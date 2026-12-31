import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bell,
  Bot,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ClipboardList,
  Download,
  LayoutDashboard,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  approveAsset,
  approvePlan,
  createCampaign,
  fetchAuditLogs,
  fetchMe,
  generateRecommendations,
  getAuthToken,
  getCampaign,
  launchCampaign,
  listCampaigns,
  login,
  regenerateAsset,
  setAuthToken,
  updateAsset,
  updateRecommendation,
} from './api';
import type {
  Asset,
  AssetContent,
  AuditLog,
  Campaign,
  CampaignBrief,
  FormField,
  Recommendation,
  User,
} from './types';

type Tab = 'dashboard' | 'brief' | 'recommendations' | 'drafts' | 'launch' | 'audit';

const DEFAULT_BRIEF: CampaignBrief = {
  eventType: 'Virtual Webinar',
  program: 'Online MBA',
  title: 'Online MBA Live Info Session',
  dateTime: '2027-01-14 6:00 PM EST',
  audience: 'Mid-career professionals with 3+ years of experience',
  registrationGoal: 120,
  paidBudget: 4000,
};

const CHAR_LIMITS: Record<string, { headline?: number; description?: number }> = {
  google_search: { headline: 30, description: 90 },
  meta: { headline: 40, description: 125 },
  linkedin: { headline: 70, description: 150 },
  retargeting: { headline: 40, description: 100 },
  organic: { headline: 80, description: 280 },
  email: { headline: 60, description: 150 },
};

function getErrorMessage(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const resp = (err as { response?: { data?: { error?: string; issues?: Array<{ message: string }> } } }).response;
    if (resp?.data?.issues?.length) {
      return `${resp.data.error ?? 'Check failed'}: ${resp.data.issues.map((i) => i.message).join(' ')}`;
    }
    if (resp?.data?.error) return resp.data.error;
  }
  return err instanceof Error ? err.message : 'Something went wrong';
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [generatorName, setGeneratorName] = useState('template');
  const [authLoading, setAuthLoading] = useState(true);

  const [email, setEmail] = useState('maya.patel@example.edu');
  const [password, setPassword] = useState('password123');
  const [loginError, setLoginError] = useState('');

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [activeCampaign, setActiveCampaign] = useState<Campaign | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');

  const [brief, setBrief] = useState<CampaignBrief>(DEFAULT_BRIEF);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [showLaunchConfirm, setShowLaunchConfirm] = useState(false);

  const [editingAssetId, setEditingAssetId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<AssetContent>({});

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setAuthLoading(false);
      return;
    }
    fetchMe()
      .then((res) => {
        setUser(res.user);
        setGeneratorName(res.generator);
      })
      .catch(() => {
        setAuthToken(null);
      })
      .finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    if (!user || user.role !== 'marketing') return;
    loadCampaignList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  async function loadCampaignList(selectId?: number) {
    try {
      const list = await listCampaigns();
      setCampaigns(list);
      const targetId = selectId ?? activeId ?? (list[0]?.id ?? null);
      if (targetId) {
        await loadCampaignDetail(targetId);
      }
      const logs = await fetchAuditLogs();
      setAuditLogs(logs);
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err) });
    }
  }

  async function loadCampaignDetail(id: number) {
    const data = await getCampaign(id);
    setActiveId(id);
    setActiveCampaign(data.campaign);
    setRecommendations(data.recommendations);
    setAssets(data.assets);
    setAuditLogs(data.auditLogs);
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await login(email, password);
      setUser(res.user);
      const me = await fetchMe();
      setGeneratorName(me.generator);
    } catch (err) {
      setLoginError(getErrorMessage(err));
    }
  }

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    setCampaigns([]);
    setActiveId(null);
    setActiveCampaign(null);
    setRecommendations([]);
    setAssets([]);
    setAuditLogs([]);
    setBanner(null);
  }

  async function handleCreateBrief(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const created = await createCampaign(brief);
      const recRes = await generateRecommendations(created.id);
      setGeneratorName(recRes.provider);
      await loadCampaignList(created.id);
      setTab('recommendations');
      setBanner({
        type: 'success',
        text: `Brief created and ${recRes.recommendations.length} channel options generated.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function handleRecUpdate(
    rec: Recommendation,
    patch: Partial<Pick<Recommendation, 'budget' | 'selected' | 'costPerRegistration'>>
  ) {
    if (!activeCampaign) return;
    try {
      const updated = await updateRecommendation(activeCampaign.id, rec.id, patch);
      setRecommendations((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err) });
    }
  }

  async function handleApprovePlan() {
    if (!activeCampaign) return;
    setBusy(true);
    setBanner(null);
    try {
      await approvePlan(activeCampaign.id);
      await loadCampaignDetail(activeCampaign.id);
      setTab('drafts');
      setBanner({ type: 'success', text: 'Plan approved and draft assets generated.' });
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  function startEdit(asset: Asset) {
    setEditingAssetId(asset.id);
    setEditDraft(JSON.parse(JSON.stringify(asset.content)));
  }

  async function saveEdit(asset: Asset) {
    if (!activeCampaign) return;
    setBusy(true);
    setBanner(null);
    try {
      await updateAsset(activeCampaign.id, asset.id, { content: editDraft });
      await loadCampaignDetail(activeCampaign.id);
      setEditingAssetId(null);
      setBanner({ type: 'success', text: `Saved edits to "${asset.title}".` });
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function handleRegenerate(asset: Asset) {
    if (!activeCampaign) return;
    setBusy(true);
    setBanner(null);
    try {
      await regenerateAsset(activeCampaign.id, asset.id);
      await loadCampaignDetail(activeCampaign.id);
      setBanner({ type: 'success', text: `Regenerated "${asset.title}".` });
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveAsset(asset: Asset) {
    if (!activeCampaign) return;
    setBusy(true);
    setBanner(null);
    try {
      await approveAsset(activeCampaign.id, asset.id);
      await loadCampaignDetail(activeCampaign.id);
      setBanner({ type: 'success', text: `Approved "${asset.title}".` });
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function handleLaunch() {
    if (!activeCampaign) return;
    setBusy(true);
    setBanner(null);
    try {
      await launchCampaign(activeCampaign.id);
      await loadCampaignList(activeCampaign.id);
      setShowLaunchConfirm(false);
      setTab('launch');
      setBanner({ type: 'success', text: 'Campaign launched (simulated)!' });
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  const selectedTotals = useMemo(() => {
    const selected = recommendations.filter((r) => r.selected);
    return {
      count: selected.length,
      budget: selected.reduce((sum, r) => sum + r.budget, 0),
      estimatedRegistrations: selected.reduce((sum, r) => sum + r.estimatedRegistrations, 0),
    };
  }, [recommendations]);

  const approvedCount = assets.filter((a) => a.status === 'approved').length;
  const allAssetsApproved = assets.length > 0 && approvedCount === assets.length;

  const filteredCampaigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return campaigns;
    return campaigns.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.program.toLowerCase().includes(q) ||
        c.eventType.toLowerCase().includes(q)
    );
  }, [campaigns, searchQuery]);

  const dashboardMetrics = useMemo(() => {
    const totalGoal = campaigns.reduce((sum, c) => sum + c.registrationGoal, 0);
    const totalBudget = campaigns.reduce((sum, c) => sum + c.paidBudget, 0);
    const launchedCount = campaigns.filter((c) => c.status === 'launched').length;
    const progressPct =
      assets.length > 0
        ? Math.round((approvedCount / assets.length) * 100)
        : activeCampaign?.status === 'launched'
          ? 100
          : campaigns.length > 0
            ? Math.round((launchedCount / campaigns.length) * 100)
            : 0;
    return { totalGoal, totalBudget, launchedCount, progressPct };
  }, [campaigns, assets.length, approvedCount, activeCampaign]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600">
        Loading EDMO 360 Campaign Planner…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <div className="flex items-center gap-2 text-indigo-600 font-semibold text-sm mb-2">
            <Sparkles className="w-4 h-4" />
            EDMO 360 · Connected University
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mb-1">Campaign Planner</h1>
          <p className="text-sm text-slate-500 mb-6">
            Sign in to turn an event brief into approved, ready-to-launch campaigns.
          </p>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {loginError && (
              <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {loginError}
              </div>
            )}
            <button
              type="submit"
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2.5 rounded-lg text-sm transition cursor-pointer"
            >
              Sign in
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200">
            <p className="text-xs font-medium text-slate-500 mb-2">Demo accounts (password123):</p>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => {
                  setEmail('maya.patel@example.edu');
                  setPassword('password123');
                }}
                className="text-left text-xs border border-slate-200 rounded-lg px-3 py-2 hover:bg-slate-50 cursor-pointer"
              >
                <span className="font-semibold text-slate-800">Maya Patel</span> — Marketing (Full access)
                <div className="text-slate-500">maya.patel@example.edu</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmail('jordan.lee@example.edu');
                  setPassword('password123');
                }}
                className="text-left text-xs border border-slate-200 rounded-lg px-3 py-2 hover:bg-slate-50 cursor-pointer"
              >
                <span className="font-semibold text-slate-800">Jordan Lee</span> — Admissions Advisor (No planner access)
                <div className="text-slate-500">jordan.lee@example.edu</div>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (user.role !== 'marketing') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-red-200 shadow-sm p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">Access Restricted</h1>
          <p className="text-sm text-slate-600 mb-6">
            You are signed in as <strong>{user.name}</strong> ({user.role.replace('_', ' ')}). Only
            Marketing users can access the EDMO 360 Campaign Planner. API requests for this role
            are also blocked with HTTP 403.
          </p>
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const weeklyPerformance = [
    { day: 'S', value: 46, gradient: 'from-indigo-500 to-blue-500' },
    { day: 'M', value: 76, gradient: 'from-violet-500 to-indigo-500' },
    { day: 'T', value: 74, gradient: 'from-purple-500 to-violet-500' },
    { day: 'W', value: 92, gradient: 'from-indigo-500 to-purple-500' },
    { day: 'T', value: 36, gradient: 'from-violet-500 to-fuchsia-400' },
    { day: 'F', value: 60, gradient: 'from-purple-500 to-indigo-500' },
    { day: 'S', value: 50, gradient: 'from-blue-500 to-indigo-500' },
  ];

  function handleExportReport() {
    const blob = new Blob(
      [JSON.stringify({ exportedAt: new Date().toISOString(), campaigns }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'edmo-360-campaign-report.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen flex bg-[#f6f8fc]">
      {/* Left Sidebar */}
      <aside className="w-64 shrink-0 bg-white border-r border-slate-200/80 flex flex-col">
        <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100">
          <div className="font-bold text-lg tracking-tight text-slate-900">EDMO 360</div>
          <span className="text-slate-400">
            <ChevronLeft className="w-4 h-4" />
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {/* WORKSPACE */}
          <div>
            <div className="px-3 mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Workspace
            </div>
            <div className="space-y-1">
              <button
                onClick={() => setTab('dashboard')}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                  tab === 'dashboard'
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <LayoutDashboard className="w-4 h-4" />
                Dashboard
              </button>
              <button
                onClick={() => setTab('brief')}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                  tab === 'brief'
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Plus className="w-4 h-4" />
                  Brief & Campaigns
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                  {campaigns.length}
                </span>
              </button>
              <button
                onClick={() => setTab('recommendations')}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                  tab === 'recommendations'
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                Recommendations
              </button>
              <button
                onClick={() => setTab('drafts')}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                  tab === 'drafts'
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-3">
                  <CheckCircle2 className="w-4 h-4" />
                  Drafts & Checks
                </span>
                {assets.length > 0 && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                    {approvedCount}/{assets.length}
                  </span>
                )}
              </button>
              <button
                onClick={() => setTab('launch')}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                  tab === 'launch'
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Rocket className="w-4 h-4" />
                Launch
              </button>
              <button
                onClick={() => setTab('audit')}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                  tab === 'audit'
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <ClipboardList className="w-4 h-4" />
                Audit Log
              </button>
            </div>
          </div>

          {/* AI TOOLS */}
          <div>
            <div className="px-3 mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              AI Tools
            </div>
            <div className="px-3 py-2 rounded-lg text-sm text-slate-600 flex items-center justify-between bg-slate-50 border border-slate-100">
              <span className="flex items-center gap-2.5">
                <Bot className="w-4 h-4 text-blue-600" />
                Generator
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-semibold uppercase">
                {generatorName}
              </span>
            </div>
          </div>

          {/* SAVED CAMPAIGNS */}
          {filteredCampaigns.length > 0 && (
            <div>
              <div className="px-3 mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Saved Campaigns
              </div>
              <div className="space-y-1">
                {filteredCampaigns.slice(0, 5).map((c) => (
                  <button
                    key={c.id}
                    onClick={async () => {
                      await loadCampaignDetail(c.id);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs transition cursor-pointer ${
                      activeId === c.id
                        ? 'bg-blue-50 text-blue-900 border border-blue-200'
                        : 'hover:bg-slate-50 text-slate-600 border border-transparent'
                    }`}
                  >
                    <div className="font-medium truncate">{c.title}</div>
                    <div className="text-[11px] text-slate-400 truncate">{c.program}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* GENERAL */}
        <div className="px-3 py-4 border-t border-slate-100">
          <div className="px-3 mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            General
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="bg-white border-b border-slate-200/80 px-6 py-3 flex items-center justify-between gap-4">
          <div className="relative w-full max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search campaigns..."
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"
            />
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              title="Messages"
            >
              <Mail className="w-4 h-4" />
            </button>
            <button
              type="button"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 relative cursor-pointer"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 absolute top-2 right-2" />
            </button>
            <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200">
              <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center">
                {user.name
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)}
              </div>
              <div className="text-xs leading-tight hidden sm:block">
                <div className="font-semibold text-slate-900">{user.name}</div>
                <div className="text-slate-500">{user.email}</div>
              </div>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 p-6 max-w-[1400px] w-full mx-auto space-y-6">
          {banner && (
            <div
              className={`rounded-xl px-4 py-3 text-sm border flex items-center justify-between ${
                banner.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <span>{banner.text}</span>
              <button
                onClick={() => setBanner(null)}
                className="text-xs underline ml-4 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* 0. Dashboard View (matching CampaignHub reference) */}
          {tab === 'dashboard' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Campaign Dashboard</h1>
                <p className="text-sm text-slate-500 mt-1">
                  Plan, execute, and optimize your Connected University campaigns with data-driven insights.
                </p>
                <div className="flex flex-wrap items-center gap-3 mt-4">
                  <button
                    onClick={() => {
                      setTab('brief');
                      setBanner(null);
                    }}
                    className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2.5 rounded-lg shadow-sm cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    New Campaign
                  </button>
                  <button
                    onClick={handleExportReport}
                    className="inline-flex items-center gap-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-sm font-medium px-4 py-2.5 rounded-lg cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Export Report
                  </button>
                </div>
              </div>

              {/* 4 KPI Stat Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
                  <div className="text-xs font-medium text-slate-500">Active Campaigns</div>
                  <div className="text-3xl font-bold text-slate-900 mt-4">{campaigns.length}</div>
                  <div className="text-xs text-slate-400 mt-3">
                    {dashboardMetrics.launchedCount} launched live
                  </div>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
                  <div className="text-xs font-medium text-slate-500">Registration Goal</div>
                  <div className="text-3xl font-bold text-slate-900 mt-4">
                    {dashboardMetrics.totalGoal > 0
                      ? dashboardMetrics.totalGoal.toLocaleString()
                      : '120'}
                  </div>
                  <div className="text-xs text-slate-400 mt-3">Across all event types</div>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
                  <div className="text-xs font-medium text-slate-500">Paid Budget</div>
                  <div className="text-3xl font-bold text-slate-900 mt-4">
                    ${dashboardMetrics.totalBudget.toLocaleString()}
                  </div>
                  <div className="text-xs text-slate-400 mt-3">
                    {recommendations.filter((r) => r.selected).length} channels selected
                  </div>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
                  <div className="text-xs font-medium text-slate-500">Asset Approval</div>
                  <div className="text-3xl font-bold text-slate-900 mt-4">
                    {dashboardMetrics.progressPct}%
                  </div>
                  <div className="text-xs text-slate-400 mt-3">
                    {approvedCount} of {assets.length} approved
                  </div>
                </div>
              </div>

              {/* Lower Grid: Performance Chart + Right Rail */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Campaign Performance Bar Chart */}
                <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs flex flex-col">
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-base font-bold text-slate-900">Campaign Performance</h2>
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                      <span className="w-2 h-2 rounded-full bg-blue-600" />
                      Weekly Engagement
                    </span>
                  </div>

                  <div className="flex-1 flex gap-4 min-h-[240px]">
                    <div className="flex flex-col justify-between text-[11px] text-slate-400 pb-6 pr-1">
                      <span>100</span>
                      <span>75</span>
                      <span>50</span>
                      <span>25</span>
                      <span>0</span>
                    </div>
                    <div className="flex-1 grid grid-cols-7 gap-3 sm:gap-5 items-end pb-1">
                      {weeklyPerformance.map((bar, idx) => (
                        <div key={idx} className="flex flex-col items-center h-full justify-end">
                          <div className="w-full flex-1 flex items-end justify-center">
                            <div
                              className={`w-full max-w-[44px] rounded-xl bg-gradient-to-t ${bar.gradient} transition-all`}
                              style={{ height: `${bar.value}%` }}
                              title={`${bar.day}: ${bar.value}%`}
                            />
                          </div>
                          <span className="text-xs text-slate-500 mt-2.5">{bar.day}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-100 text-xs">
                    <span className="text-slate-500">
                      Average: <strong className="text-slate-900">62%</strong>
                    </span>
                    <span className="text-slate-500">
                      Peak: <strong className="text-blue-600">92%</strong>
                    </span>
                  </div>
                </div>

                {/* Right Column */}
                <div className="space-y-5">
                  {/* Upcoming Events */}
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs">
                    <h2 className="text-base font-bold text-slate-900 mb-4">Upcoming Events</h2>
                    <div className="space-y-1 mb-4">
                      <div className="text-sm font-semibold text-slate-900">
                        {activeCampaign?.title ?? 'Campaign Review Meeting'}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" />
                        {activeCampaign?.dateTime ?? 'Time : 02.00 pm - 04.00 pm'}
                      </div>
                    </div>
                    <button
                      onClick={() => setTab(activeCampaign ? 'drafts' : 'brief')}
                      className="w-full inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium py-2.5 rounded-lg cursor-pointer"
                    >
                      {activeCampaign ? 'Open Planner' : 'Create Event Brief'}
                    </button>
                  </div>

                  {/* Campaign Progress Donut */}
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs flex flex-col items-center">
                    <h2 className="text-base font-bold text-slate-900 self-start mb-4">
                      Campaign Progress
                    </h2>
                    <div
                      className="w-36 h-36 rounded-full flex items-center justify-center relative"
                      style={{
                        background: `conic-gradient(#2563eb ${dashboardMetrics.progressPct * 3.6}deg, #e2e8f0 0deg)`,
                      }}
                    >
                      <div className="w-28 h-28 rounded-full bg-white flex flex-col items-center justify-center">
                        <span className="text-2xl font-bold text-slate-900">
                          {dashboardMetrics.progressPct}%
                        </span>
                        <span className="text-[11px] text-slate-500">Campaign Goal</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 1. Brief */}
          {tab === 'brief' && (
            <section className="bg-white rounded-xl border border-slate-200 p-6">
              <h2 className="text-lg font-semibold text-slate-900 mb-1">Create Event Brief</h2>
              <p className="text-sm text-slate-500 mb-5">
                Describe the Connected University event and EDMO 360 will generate channel recommendations.
              </p>
              <form onSubmit={handleCreateBrief} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Event Type</label>
                  <input
                    value={brief.eventType}
                    onChange={(e) => setBrief({ ...brief, eventType: e.target.value })}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Program</label>
                  <input
                    value={brief.program}
                    onChange={(e) => setBrief({ ...brief, program: e.target.value })}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Event Title</label>
                  <input
                    value={brief.title}
                    onChange={(e) => setBrief({ ...brief, title: e.target.value })}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date & Time</label>
                  <input
                    value={brief.dateTime}
                    onChange={(e) => setBrief({ ...brief, dateTime: e.target.value })}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Target Audience</label>
                  <input
                    value={brief.audience}
                    onChange={(e) => setBrief({ ...brief, audience: e.target.value })}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Registration Goal
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={brief.registrationGoal}
                    onChange={(e) =>
                      setBrief({ ...brief, registrationGoal: Number(e.target.value) })
                    }
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Paid Budget ($)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={brief.paidBudget}
                    onChange={(e) => setBrief({ ...brief, paidBudget: Number(e.target.value) })}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="md:col-span-2 pt-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-medium px-5 py-2.5 rounded-lg cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    {busy ? 'Generating…' : 'Generate Recommendations'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* 2. Recommendations */}
          {tab === 'recommendations' && (
            <section className="space-y-4">
              {!activeCampaign ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  Create or select a campaign brief first.
                </div>
              ) : (
                <>
                  <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-semibold text-slate-900">
                        {activeCampaign.title}
                      </h2>
                      <p className="text-xs text-slate-500">
                        Goal: {activeCampaign.registrationGoal} registrations · Paid budget: $
                        {activeCampaign.paidBudget.toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-6">
                      <div className="text-right">
                        <div className="text-xs text-slate-500">Selected Budget</div>
                        <div className="text-lg font-bold text-slate-900">
                          ${selectedTotals.budget.toLocaleString()}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-slate-500">Est. Registrations</div>
                        <div
                          className={`text-lg font-bold ${
                            selectedTotals.estimatedRegistrations >= activeCampaign.registrationGoal
                              ? 'text-emerald-600'
                              : 'text-amber-600'
                          }`}
                        >
                          {selectedTotals.estimatedRegistrations} / {activeCampaign.registrationGoal}
                        </div>
                      </div>
                      <button
                        onClick={handleApprovePlan}
                        disabled={busy || selectedTotals.count === 0}
                        className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2.5 rounded-lg cursor-pointer"
                      >
                        Approve Plan & Generate Drafts
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {recommendations.map((rec) => (
                      <div
                        key={rec.id}
                        className={`bg-white rounded-xl border p-5 transition ${
                          rec.selected ? 'border-indigo-300 shadow-sm' : 'border-slate-200 opacity-75'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="font-semibold text-slate-900 text-sm">{rec.label}</div>
                            <div className="text-xs text-slate-500 mt-0.5">{rec.audience}</div>
                          </div>
                          <input
                            type="checkbox"
                            checked={rec.selected}
                            onChange={(e) => handleRecUpdate(rec, { selected: e.target.checked })}
                            className="w-4 h-4 accent-indigo-600 mt-1 cursor-pointer"
                          />
                        </div>
                        <p className="text-xs text-slate-600 mt-3">{rec.reason}</p>
                        <div className="grid grid-cols-3 gap-3 mt-4 pt-3 border-t border-slate-100">
                          <div>
                            <label className="block text-[11px] text-slate-500">Budget ($)</label>
                            <input
                              type="number"
                              min={0}
                              value={rec.budget}
                              onChange={(e) =>
                                handleRecUpdate(rec, { budget: Number(e.target.value) })
                              }
                              className="w-full mt-1 rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500">CPR ($)</label>
                            <input
                              type="number"
                              min={1}
                              value={rec.costPerRegistration}
                              onChange={(e) =>
                                handleRecUpdate(rec, {
                                  costPerRegistration: Number(e.target.value),
                                })
                              }
                              className="w-full mt-1 rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-500">Est. Regs</div>
                            <div className="mt-1.5 text-sm font-bold text-indigo-700">
                              {rec.estimatedRegistrations}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {/* 3. Drafts & Checks */}
          {tab === 'drafts' && (
            <section className="space-y-4">
              {assets.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  Approve a campaign plan in Step 2 to generate ad copy, landing page, and registration form drafts.
                </div>
              ) : (
                assets.map((asset) => {
                  const isEditing = editingAssetId === asset.id;
                  const limits = asset.channel ? CHAR_LIMITS[asset.channel] : undefined;
                  const displayContent = isEditing ? editDraft : asset.content;

                  return (
                    <div
                      key={asset.id}
                      className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold text-slate-900 text-sm">{asset.title}</h3>
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                                asset.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {asset.status}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              v{asset.version} · {asset.provider}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {isEditing ? (
                            <>
                              <button
                                onClick={() => saveEdit(asset)}
                                disabled={busy}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                onClick={() => setEditingAssetId(null)}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() => startEdit(asset)}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => handleRegenerate(asset)}
                                disabled={busy}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" />
                                Regenerate
                              </button>
                              <button
                                onClick={() => handleApproveAsset(asset)}
                                disabled={busy || asset.status === 'approved'}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                {asset.status === 'approved' ? 'Approved' : 'Approve'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {asset.issues.length > 0 && (
                        <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-1">
                          {asset.issues.map((issue, idx) => (
                            <div
                              key={idx}
                              className="flex items-center gap-2 text-xs text-red-700"
                            >
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>{issue.message}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {isEditing ? (
                        <div className="space-y-3 pt-2">
                          {typeof editDraft.headline === 'string' && (
                            <div>
                              <div className="flex justify-between text-xs text-slate-500 mb-1">
                                <span>Headline</span>
                                {limits?.headline && (
                                  <span
                                    className={
                                      editDraft.headline.length > limits.headline
                                        ? 'text-red-600 font-semibold'
                                        : ''
                                    }
                                  >
                                    {editDraft.headline.length} / {limits.headline}
                                  </span>
                                )}
                              </div>
                              <input
                                value={editDraft.headline}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, headline: e.target.value })
                                }
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                              />
                            </div>
                          )}
                          {typeof editDraft.subheadline === 'string' && (
                            <div>
                              <label className="block text-xs text-slate-500 mb-1">Subheadline</label>
                              <input
                                value={editDraft.subheadline}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, subheadline: e.target.value })
                                }
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                              />
                            </div>
                          )}
                          {typeof editDraft.description === 'string' && (
                            <div>
                              <div className="flex justify-between text-xs text-slate-500 mb-1">
                                <span>Description</span>
                                {limits?.description && (
                                  <span
                                    className={
                                      editDraft.description.length > limits.description
                                        ? 'text-red-600 font-semibold'
                                        : ''
                                    }
                                  >
                                    {editDraft.description.length} / {limits.description}
                                  </span>
                                )}
                              </div>
                              <textarea
                                rows={3}
                                value={editDraft.description}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, description: e.target.value })
                                }
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                              />
                            </div>
                          )}
                          {typeof editDraft.body === 'string' && (
                            <div>
                              <label className="block text-xs text-slate-500 mb-1">Body</label>
                              <textarea
                                rows={4}
                                value={editDraft.body}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, body: e.target.value })
                                }
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                              />
                            </div>
                          )}
                          {asset.kind === 'registration_form' && Array.isArray(editDraft.fields) && (
                            <div className="space-y-2">
                              <div className="text-xs font-medium text-slate-600">Form Fields</div>
                              {editDraft.fields.map((field: FormField, idx: number) => (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs"
                                >
                                  <span>
                                    <strong>{field.label}</strong> ({field.type}
                                    {field.required ? ', required' : ''})
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = editDraft.fields!.filter((_, i) => i !== idx);
                                      setEditDraft({ ...editDraft, fields: next });
                                    }}
                                    className="text-red-600 hover:text-red-800 cursor-pointer"
                                    title="Remove field"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => {
                                  const next: FormField[] = [
                                    ...(editDraft.fields ?? []),
                                    {
                                      name: 'emailConsent',
                                      label:
                                        'I consent to receive event updates and emails from Connected University.',
                                      type: 'checkbox',
                                      required: true,
                                    },
                                  ];
                                  setEditDraft({ ...editDraft, fields: next });
                                }}
                                className="text-xs text-indigo-600 font-medium hover:underline cursor-pointer"
                              >
                                + Add email-consent checkbox
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-sm text-slate-700 space-y-1.5 bg-slate-50 rounded-lg p-3 border border-slate-100">
                          {displayContent.headline && (
                            <div>
                              <span className="text-xs font-medium text-slate-400">Headline: </span>
                              <span className="font-medium text-slate-900">
                                {displayContent.headline}
                              </span>
                            </div>
                          )}
                          {displayContent.subheadline && (
                            <div>
                              <span className="text-xs font-medium text-slate-400">
                                Subheadline:{' '}
                              </span>
                              {displayContent.subheadline}
                            </div>
                          )}
                          {displayContent.description && (
                            <div>
                              <span className="text-xs font-medium text-slate-400">
                                Description:{' '}
                              </span>
                              {displayContent.description}
                            </div>
                          )}
                          {displayContent.body && (
                            <p className="whitespace-pre-line text-xs text-slate-600 pt-1">
                              {displayContent.body}
                            </p>
                          )}
                          {Array.isArray(displayContent.fields) && (
                            <ul className="space-y-1 pt-1 text-xs">
                              {displayContent.fields.map((f, idx) => (
                                <li key={idx} className="flex items-center gap-2">
                                  <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] uppercase text-slate-500">
                                    {f.type}
                                  </span>
                                  <span>{f.label}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                          {displayContent.cta && (
                            <div className="text-xs text-indigo-700 font-medium pt-1">
                              CTA: {displayContent.cta}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </section>
          )}

          {/* 4. Launch */}
          {tab === 'launch' && (
            <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
              {!activeCampaign ? (
                <p className="text-sm text-slate-500">Select a campaign to review launch status.</p>
              ) : activeCampaign.status === 'launched' ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-3 text-emerald-700">
                    <CheckCircle2 className="w-6 h-6" />
                    <div>
                      <h2 className="text-lg font-semibold">Campaign is Live (Simulated)</h2>
                      <p className="text-xs text-slate-500">
                        Launched at {activeCampaign.launchedAt}
                      </p>
                    </div>
                  </div>
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                    {assets.map((a) => (
                      <div key={a.id} className="px-4 py-3 flex items-center justify-between text-sm">
                        <span className="font-medium text-slate-800">{a.title}</span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-medium">
                          Live
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">Ready to Launch?</h2>
                    <p className="text-sm text-slate-500">
                      Every asset must be approved and pass compliance checks before launch.
                    </p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 text-sm flex items-center justify-between">
                    <span>Approved Assets</span>
                    <span className="font-bold">
                      {approvedCount} / {assets.length}
                    </span>
                  </div>
                  {showLaunchConfirm ? (
                    <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 space-y-3">
                      <p className="text-sm text-indigo-900 font-medium">
                        Confirm simulated launch for "{activeCampaign.title}" with {assets.length}{' '}
                        approved assets?
                      </p>
                      <div className="flex gap-2">
                        <button
                          onClick={handleLaunch}
                          disabled={busy}
                          className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-4 py-2 rounded-lg cursor-pointer"
                        >
                          <Rocket className="w-4 h-4" />
                          Confirm Launch
                        </button>
                        <button
                          onClick={() => setShowLaunchConfirm(false)}
                          className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-700 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => setShowLaunchConfirm(true)}
                      disabled={!allAssetsApproved}
                      className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-medium px-5 py-2.5 rounded-lg cursor-pointer"
                    >
                      <Rocket className="w-4 h-4" />
                      Launch Campaign (Simulated)
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 5. Audit Log */}
          {tab === 'audit' && (
            <section className="bg-white rounded-xl border border-slate-200 p-6">
              <div className="flex items-center gap-2 mb-4">
                <ClipboardList className="w-5 h-5 text-indigo-600" />
                <h2 className="text-lg font-semibold text-slate-900">Audit Log</h2>
              </div>
              {auditLogs.length === 0 ? (
                <p className="text-sm text-slate-500">No audit events recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2 pr-4 font-medium">Time (UTC)</th>
                        <th className="py-2 pr-4 font-medium">User</th>
                        <th className="py-2 pr-4 font-medium">Action</th>
                        <th className="py-2 font-medium">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-2.5 pr-4 whitespace-nowrap text-slate-500">
                            {log.created_at}
                          </td>
                          <td className="py-2.5 pr-4 whitespace-nowrap">
                            <span className="font-medium text-slate-800">{log.user_name}</span>{' '}
                            <span className="text-slate-400">({log.user_email})</span>
                          </td>
                          <td className="py-2.5 pr-4 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px]">
                              {log.action}
                            </span>
                          </td>
                          <td className="py-2.5 text-slate-600">{log.details}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
