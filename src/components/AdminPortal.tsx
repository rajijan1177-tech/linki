import { useState, useEffect } from 'react';
import { ArrowLeft, LogOut, ShieldCheck } from 'lucide-react';
import { apiRequest, formatDate, formatDateTime, formatMoney, setAdminToken } from '../lib/api.ts';
import type { PaymentItem, SubscriptionPlan } from '../types.ts';

interface AdminPortalProps {
  onBackToBrowser: () => void;
}

interface AdminOverview {
  metrics: {
    totalUsers: number;
    activeSubscriptions: number;
    expiredSubscriptions: number;
    mrrCents: number;
    totalAiRequests: number;
    totalTokens: number;
    totalAiCostUsd: number;
    totalRecommendations: number;
    failedPayments: number;
  };
  users: Array<{
    id: string;
    fullName: string;
    email: string;
    emailVerified: boolean;
    status: 'active' | 'suspended';
    subscriptionStatus: string;
    planName: string;
    expiryDate: string | null;
    aiRequests: number;
    totalTokens: number;
  }>;
  plans: SubscriptionPlan[];
  payments: PaymentItem[];
  webhooks: Array<{
    id: string;
    provider: string;
    eventId: string;
    eventType: string;
    signatureVerified: boolean;
    payloadSummary: string;
    receivedAt: string;
  }>;
  gateways: Array<{
    provider: 'stripe' | 'razorpay';
    mode: 'test' | 'live';
    enabled: boolean;
    webhookConfigured: boolean;
  }>;
  aiSettings: {
    activeModel: string;
    pageAnalysisEnabled: boolean;
    networkMatchingEnabled: boolean;
    messageGenerationEnabled: boolean;
    missingConnectionsEnabled: boolean;
  };
  integrations: Array<{
    id: string;
    name: string;
    domain: string;
    category: string;
    adapterType: string;
    status: 'active' | 'suspended' | 'planned';
    healthStatus: string;
  }>;
  auditLogs: Array<{
    id: string;
    actor: string;
    category: string;
    action: string;
    target: string;
    details: string;
    createdAt: string;
  }>;
}

type AdminTab = 'analytics' | 'users' | 'plans' | 'payments' | 'ai' | 'integrations' | 'audit';

export function AdminPortal({ onBackToBrowser }: AdminPortalProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('analytics');
  const [data, setData] = useState<AdminOverview | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void checkStatus();
  }, []);

  async function checkStatus() {
    setStatusLoading(true);
    try {
      const res = await apiRequest<{
        needsInitialSetup: boolean;
        authenticated: boolean;
      }>('/api/admin/status', { admin: true });
      setNeedsSetup(res.needsInitialSetup);
      setAuthenticated(res.authenticated);
      if (res.authenticated) await loadOverview();
    } finally {
      setStatusLoading(false);
    }
  }

  async function loadOverview() {
    const res = await apiRequest<AdminOverview>('/api/admin/overview', { admin: true });
    setData(res);
  }

  async function handleClaim(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await apiRequest<{ ok: boolean; token: string }>('/api/admin/claim', {
        method: 'POST',
        body: JSON.stringify({ passcode }),
        admin: true,
      });
      setAdminToken(res.token);
      setAuthenticated(true);
      setNeedsSetup(false);
      await loadOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to claim admin access.');
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await apiRequest<{ ok: boolean; token: string }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ passcode }),
        admin: true,
      });
      setAdminToken(res.token);
      setAuthenticated(true);
      await loadOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid passcode.');
    }
  }

  async function handleLogout() {
    await apiRequest('/api/admin/logout', { method: 'POST', admin: true });
    setAdminToken(null);
    setAuthenticated(false);
    setData(null);
    setPasscode('');
  }

  const notify = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2600);
  };

  if (statusLoading) {
    return (
      <div className="flex h-full items-center justify-center bg-[#F7F8FA] text-sm text-slate-500 dark:bg-[#0B0F17]">
        Checking administrator status…
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex h-full items-center justify-center bg-[#F7F8FA] p-4 dark:bg-[#0B0F17]">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-5 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-blue-600">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Administrator Portal
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {needsSetup ? 'First-run setup: claim your admin passcode' : 'Enter administrator passcode'}
              </p>
            </div>
          </div>

          {authError && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {authError}
            </div>
          )}

          <form onSubmit={needsSetup ? handleClaim : handleLogin} className="space-y-4">
            <input
              type="password"
              required
              minLength={needsSetup ? 8 : 1}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={needsSetup ? 'Choose passcode (8+ chars)' : 'Administrator passcode'}
              className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 py-2.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              {needsSetup ? 'Claim Admin Access' : 'Sign in to Admin Portal'}
            </button>
          </form>

          {needsSetup && (
            <p className="mt-4 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Once claimed, this bootstrap form locks automatically. You can also configure <code className="font-mono">ADMIN_PASSCODE</code> in server Secrets.
            </p>
          )}

          <button
            type="button"
            onClick={onBackToBrowser}
            className="mt-5 flex w-full items-center justify-center gap-1.5 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Linki
          </button>
        </div>
      </div>
    );
  }

  const usersFiltered = (data?.users || []).filter(
    (u) =>
      u.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase()),
  );

  return (
    <div className="flex h-full bg-[#F7F8FA] dark:bg-[#0B0F17]">
      <aside className="flex w-56 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex h-14 items-center gap-2 border-b border-slate-200 px-4 dark:border-slate-800">
          <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Admin Portal
          </span>
        </div>

        <nav className="flex-1 space-y-0.5 p-2.5 text-xs font-medium">
          {(
            [
              ['analytics', 'Analytics'],
              ['users', 'Users'],
              ['plans', 'Plans & Pricing'],
              ['payments', 'Payments & Gateways'],
              ['ai', 'AI Management'],
              ['integrations', 'Integrations'],
              ['audit', 'Audit Logs'],
            ] as Array<[AdminTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`block w-full rounded-lg px-3 py-2 text-left transition-colors ${
                tab === id
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="space-y-1.5 border-t border-slate-200 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onBackToBrowser}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 text-xs font-medium text-white dark:bg-slate-100 dark:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Browser
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex w-full items-center justify-center gap-1.5 py-1.5 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto px-6 py-7 lg:px-10">
        {notice && (
          <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
            {notice}
          </div>
        )}

        {data && tab === 'analytics' && (
          <div className="mx-auto max-w-5xl space-y-6">
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
              SaaS Analytics Overview
            </h1>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[
                ['Total users', data.metrics.totalUsers],
                ['Active subscriptions', data.metrics.activeSubscriptions],
                ['Expired subscriptions', data.metrics.expiredSubscriptions],
                ['Estimated MRR', formatMoney(data.metrics.mrrCents, 'USD')],
                ['AI requests', data.metrics.totalAiRequests],
                ['Total tokens', data.metrics.totalTokens.toLocaleString()],
                ['Recommendations', data.metrics.totalRecommendations],
                ['Failed payments', data.metrics.failedPayments],
              ].map(([label, val]) => (
                <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
                  <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                    {val}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {data && tab === 'users' && (
          <div className="mx-auto max-w-6xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                User Management
              </h1>
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name or email…"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-white"
              />
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900/50">
                  <tr>
                    <th className="px-4 py-3 font-medium">User</th>
                    <th className="px-4 py-3 font-medium">Plan</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">AI Calls</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {usersFiltered.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                        No registered users match your search.
                      </td>
                    </tr>
                  ) : (
                    usersFiltered.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900 dark:text-white">{u.fullName}</div>
                          <div className="text-slate-500">{u.email} · {u.emailVerified ? 'Verified' : 'Unverified'}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {u.planName} ({u.subscriptionStatus})
                        </td>
                        <td className="px-4 py-3 capitalize font-medium text-slate-700 dark:text-slate-200">
                          {u.status}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {u.aiRequests}
                        </td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/api/admin/users/${u.id}/subscription`, {
                                method: 'POST',
                                admin: true,
                                body: JSON.stringify({ action: 'extend', days: 30 }),
                              });
                              await loadOverview();
                              notify(`Extended ${u.email} by 30 days.`);
                            }}
                            className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                          >
                            +30d
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/api/admin/users/${u.id}`, {
                                method: 'PATCH',
                                admin: true,
                                body: JSON.stringify({ status: u.status === 'active' ? 'suspended' : 'active' }),
                              });
                              await loadOverview();
                              notify(`Updated ${u.email} status.`);
                            }}
                            className="font-medium text-slate-600 hover:underline dark:text-slate-300"
                          >
                            {u.status === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {data && tab === 'plans' && (
          <div className="mx-auto max-w-4xl space-y-5">
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
              Subscription Plans & Pricing
            </h1>
            <div className="space-y-4">
              {data.plans.map((plan) => (
                <div key={plan.id} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div>
                      <label className="text-[11px] text-slate-500">Plan name</label>
                      <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{plan.name}</div>
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500">Price (cents)</label>
                      <input
                        type="number"
                        defaultValue={plan.priceCents}
                        onBlur={async (e) => {
                          await apiRequest(`/api/admin/plans/${plan.id}`, {
                            method: 'PATCH',
                            admin: true,
                            body: JSON.stringify({ priceCents: Number(e.target.value) }),
                          });
                          await loadOverview();
                          notify('Plan pricing updated.');
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500">Currency</label>
                      <input
                        defaultValue={plan.currency}
                        onBlur={async (e) => {
                          await apiRequest(`/api/admin/plans/${plan.id}`, {
                            method: 'PATCH',
                            admin: true,
                            body: JSON.stringify({ currency: e.target.value }),
                          });
                          await loadOverview();
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500">AI limit / month</label>
                      <input
                        type="number"
                        defaultValue={plan.aiRequestsLimit}
                        onBlur={async (e) => {
                          await apiRequest(`/api/admin/plans/${plan.id}`, {
                            method: 'PATCH',
                            admin: true,
                            body: JSON.stringify({ aiRequestsLimit: Number(e.target.value) }),
                          });
                          await loadOverview();
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {data && tab === 'payments' && (
          <div className="mx-auto max-w-5xl space-y-6">
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
              Payment Gateways & Webhooks
            </h1>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {data.gateways.map((gw) => (
                <div key={gw.provider} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-semibold capitalize text-slate-900 dark:text-white">
                      {gw.provider}
                    </h3>
                    <span className="text-xs text-slate-500">
                      Webhook: {gw.webhookConfigured ? 'Env configured' : 'Sandbox HMAC'}
                    </span>
                  </div>
                  <div className="mt-4 flex items-center gap-3 text-xs">
                    <select
                      value={gw.mode}
                      onChange={async (e) => {
                        await apiRequest(`/api/admin/gateways/${gw.provider}`, {
                          method: 'PATCH',
                          admin: true,
                          body: JSON.stringify({ mode: e.target.value }),
                        });
                        await loadOverview();
                        notify(`${gw.provider} mode updated.`);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="test">Test mode</option>
                      <option value="live">Live mode</option>
                    </select>
                    <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={gw.enabled}
                        onChange={async (e) => {
                          await apiRequest(`/api/admin/gateways/${gw.provider}`, {
                            method: 'PATCH',
                            admin: true,
                            body: JSON.stringify({ enabled: e.target.checked }),
                          });
                          await loadOverview();
                        }}
                      />
                      Enabled
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900/50">
                  <tr>
                    <th className="px-4 py-3 font-medium">Payment</th>
                    <th className="px-4 py-3 font-medium">Provider</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Amount</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.payments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-5 text-center text-slate-500">
                        No transactions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono text-[11px]">{p.providerOrderId}</td>
                        <td className="px-4 py-3 capitalize">{p.provider} ({p.mode})</td>
                        <td className="px-4 py-3 capitalize font-medium">{p.status}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatMoney(p.amountCents, p.currency)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {p.status === 'successful' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiRequest(`/api/admin/payments/${p.id}/refund`, {
                                  method: 'POST',
                                  admin: true,
                                });
                                await loadOverview();
                                notify('Payment refunded.');
                              }}
                              className="font-medium text-red-600 hover:underline dark:text-red-400"
                            >
                              Refund
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {data && tab === 'ai' && (
          <div className="mx-auto max-w-4xl space-y-5">
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
              AI Management
            </h1>
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-[#111827]">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Active model (server-side Gemini API)
                </label>
                <select
                  value={data.aiSettings.activeModel}
                  onChange={async (e) => {
                    await apiRequest('/api/admin/ai-settings', {
                      method: 'PATCH',
                      admin: true,
                      body: JSON.stringify({ activeModel: e.target.value }),
                    });
                    await loadOverview();
                    notify('AI model updated.');
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="gemini-helium">gemini-helium (Recommended balanced reasoning)</option>
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast & low cost)</option>
                </select>
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  API credentials are managed securely via server-side environment secrets.
                </p>
              </div>

              <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2 text-xs dark:divide-slate-800 dark:border-slate-800">
                {(
                  [
                    ['pageAnalysisEnabled', 'Page analysis'],
                    ['networkMatchingEnabled', 'Two-way network matching'],
                    ['messageGenerationEnabled', 'Personalised message generation'],
                    ['missingConnectionsEnabled', 'Missing connections analysis'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between py-3">
                    <span className="font-medium text-slate-700 dark:text-slate-200">{label}</span>
                    <input
                      type="checkbox"
                      checked={data.aiSettings[key]}
                      onChange={async (e) => {
                        await apiRequest('/api/admin/ai-settings', {
                          method: 'PATCH',
                          admin: true,
                          body: JSON.stringify({ [key]: e.target.checked }),
                        });
                        await loadOverview();
                      }}
                    />
                  </label>
                ))}
              </div>

              <div className="border-t border-slate-100 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                Cumulative estimated AI spend:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                  ${data.metrics.totalAiCostUsd.toFixed(4)}
                </strong>{' '}
                across {data.metrics.totalTokens.toLocaleString()} tokens.
              </div>
            </div>
          </div>
        )}

        {data && tab === 'integrations' && (
          <div className="mx-auto max-w-4xl space-y-5">
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
              Authorised Website Integrations
            </h1>
            <div className="space-y-3">
              {data.integrations.map((int) => (
                <div key={int.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
                  <div>
                    <div className="font-display text-sm font-semibold text-slate-900 dark:text-white">{int.name}</div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {int.domain} · {int.adapterType.replace(/_/g, ' ')} · Health: {int.healthStatus}
                    </div>
                  </div>
                  <select
                    value={int.status}
                    onChange={async (e) => {
                      await apiRequest(`/api/admin/integrations/${int.id}`, {
                        method: 'PATCH',
                        admin: true,
                        body: JSON.stringify({ status: e.target.value }),
                      });
                      await loadOverview();
                      notify(`${int.name} status updated.`);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="planned">Planned</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        {data && tab === 'audit' && (
          <div className="mx-auto max-w-5xl space-y-5">
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
              Administrator & Security Audit Logs
            </h1>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900/50">
                  <tr>
                    <th className="px-4 py-3 font-medium">Action</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-4 py-3 font-medium">Actor</th>
                    <th className="px-4 py-3 font-medium">Details</th>
                    <th className="px-4 py-3 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{log.action}</td>
                      <td className="px-4 py-2.5 capitalize text-slate-600 dark:text-slate-300">{log.category}</td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{log.actor}</td>
                      <td className="px-4 py-2.5 text-slate-500">{log.details}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-400">
                        {formatDateTime(log.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
