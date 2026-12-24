import React, { useEffect, useState, useCallback } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Loader2,
  RefreshCw,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import PageHeader from '../components/ui/PageHeader';
import StatusBadge from '../components/ui/StatusBadge';
import EmptyState from '../components/ui/EmptyState';
import AlertBanner from '../components/ui/AlertBanner';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';

function formatTimestamp(value) {
  if (!value) return 'Never';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleString();
}

export default function MultiHouseholdInvestigationPage() {
  const { user } = useAuth() || {};
  const [dashboard, setDashboard] = useState(null);
  const [selectedMeterId, setSelectedMeterId] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const homePath = user?.role === 'officer' ? '/officer' : '/admin';

  const loadDashboard = useCallback(async (meterFilter = selectedMeterId, isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const params = meterFilter ? { meter_id: meterFilter } : undefined;
      const response = await api.get('/apspdcl/investigation-dashboard', { params });
      setDashboard(response.data);
    } catch (err) {
      const message =
        err?.response?.data?.error ||
        err?.message ||
        'Failed to load multi-household investigation dashboard.';
      setError(message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedMeterId]);

  useEffect(() => {
    loadDashboard(selectedMeterId, false);
  }, [selectedMeterId, loadDashboard]);

  const apspdcl = dashboard?.apspdcl || {};
  const summary = dashboard?.meter_summary || {};
  const meters = dashboard?.meters || [];
  const latestReadings = dashboard?.latest_readings || [];
  const consumptionAnomalies = dashboard?.consumption_anomalies || [];
  const tamperEvents = dashboard?.tamper_events || [];
  const householdHistory = dashboard?.household_history || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Multi-Household Investigation Dashboard"
        description="Independent consumption anomaly detection (Engine A) and meter-reported tamper indicators (Engine B) across registered household meters."
        breadcrumbs={[{ label: 'Dashboard', to: homePath }, { label: 'Multi-Household' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by meter"
              value={selectedMeterId}
              onChange={(e) => setSelectedMeterId(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="">All Registered Meters</option>
              {meters.map((meter) => (
                <option key={meter.meter_id} value={meter.meter_id}>
                  {meter.meter_id} {meter.household_label ? `(${meter.household_label})` : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => loadDashboard(selectedMeterId, true)}
              disabled={refreshing}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-navy-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      {/* APSPDCL Live Connection Banner */}
      <div
        className={`flex flex-col gap-2 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
          apspdcl.connected
            ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
            : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
        }`}
      >
        <div className="flex items-start gap-3">
          {apspdcl.connected ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          )}
          <div>
            <span className="text-sm font-semibold">
              {apspdcl.status_label || 'REAL DATA NOT CONNECTED'}
            </span>
            <p className="mt-0.5 text-xs opacity-90">
              {apspdcl.message ||
                'APSPDCL LIVE DATA NOT CONNECTED — AUTHORIZED DATA ACCESS REQUIRED.'}
            </p>
          </div>
        </div>
        <div className="text-xs">
          Last Feed Sync:{' '}
          <span className="font-semibold">{formatTimestamp(apspdcl.last_feed_sync_at)}</span>
        </div>
      </div>

      <AlertBanner type="error" message={error} />

      {loading && !dashboard ? (
        <div className="surface-card rounded-xl flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-sky-600" />
          <span>Loading multi-household investigation data...</span>
        </div>
      ) : (
        <>
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="surface-card rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Total Registered Meters</span>
                <Cpu className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              </div>
              <div className="mt-2 text-2xl font-bold">{summary.total_meters ?? 0}</div>
            </div>

            <div className="surface-card rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Connected Meters</span>
                <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {summary.connected_meters ?? 0}
              </div>
            </div>

            <div className="surface-card rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Disconnected Meters</span>
                <WifiOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-amber-600 dark:text-amber-400">
                {summary.disconnected_meters ?? 0}
              </div>
            </div>

            <div className="surface-card rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Pending Investigations</span>
                <ShieldAlert className="h-4 w-4 text-rose-600 dark:text-rose-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-rose-600 dark:text-rose-400">
                {summary.pending_investigations ?? 0}
              </div>
            </div>
          </div>

          {/* Two Independent Detection Engines */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {/* Engine A */}
            <section className="surface-card rounded-xl p-5">
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold">Engine A: Consumption Anomalies</h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Statistical & Isolation Forest alerts. Anomalies indicate unusual usage, not
                    verified electricity theft.
                  </p>
                </div>
                <span className="rounded-full border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 px-2.5 py-0.5 text-xs font-medium text-sky-700 dark:text-sky-300">
                  {consumptionAnomalies.length} alerts
                </span>
              </div>

              {consumptionAnomalies.length === 0 ? (
                <EmptyState
                  title="No consumption anomalies"
                  description="No unusual consumption changes were flagged for the current meter filter."
                />
              ) : (
                <div className="space-y-3">
                  {consumptionAnomalies.map((item) => (
                    <div
                      key={item.record_id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-navy-950/60 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                          <span className="font-mono text-sm font-semibold">{item.meter_id}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={item.risk_level || 'Medium'} />
                          <StatusBadge status={item.data_source} />
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">
                        {item.evidence}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>Usage: {item.units_kwh} kWh</span>
                        <span>Score: {item.anomaly_score}</span>
                        <span>{formatTimestamp(item.recorded_at)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Engine B */}
            <section className="surface-card rounded-xl p-5">
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold">
                    Engine B: Meter-Reported Tamper Events
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Documented meter event codes only (never inferred from ordinary kWh values).
                  </p>
                </div>
                <span className="rounded-full border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-2.5 py-0.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {tamperEvents.length} events
                </span>
              </div>

              {tamperEvents.length === 0 ? (
                <EmptyState
                  title="No tamper events reported"
                  description="Only documented meter-reported tamper event codes appear here."
                />
              ) : (
                <div className="space-y-3">
                  {tamperEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-navy-950/60 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ShieldAlert className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                          <span className="font-mono text-sm font-semibold">{ev.meter_id}</span>
                          <span className="rounded bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-2 py-0.5 font-mono text-xs text-rose-700 dark:text-rose-300">
                            {ev.event_code}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={ev.severity} />
                          <StatusBadge status={ev.data_source} />
                        </div>
                      </div>
                      <p className="mt-2 break-all font-mono text-xs text-slate-700 dark:text-slate-300">
                        Evidence: {ev.raw_evidence || 'Meter event code'}
                      </p>
                      <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                        Occurred: {formatTimestamp(ev.occurred_at)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Household-wise History Chart */}
          <section className="surface-card rounded-xl p-5">
            <h2 className="text-base font-semibold">Household-Wise Consumption History</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Aggregated kWh from authorized genuine readings{' '}
              {selectedMeterId ? `for meter ${selectedMeterId}` : 'across filtered meters'}.
            </p>
            {householdHistory.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  title="No genuine historical records"
                  description="Import authorized household readings to view consumption trends."
                />
              </div>
            ) : (
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={householdHistory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.35} />
                    <XAxis dataKey="date" stroke="#64748b" fontSize={12} />
                    <YAxis stroke="#64748b" fontSize={12} />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey="units_kwh"
                      stroke="#0d9488"
                      fill="#0d9488"
                      fillOpacity={0.18}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Registered Meters & Latest Genuine Readings */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <section className="surface-card rounded-xl p-5">
              <h2 className="mb-3 text-base font-semibold">Registered Meters</h2>
              {meters.length === 0 ? (
                <EmptyState
                  title="No household meters registered"
                  description="Register a household meter or import an authorized CSV with meter_id."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase">
                      <tr>
                        <th className="py-2 pr-3">Meter ID</th>
                        <th className="py-2 pr-3">Household</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Source</th>
                        <th className="py-2">Last Comm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                      {meters.map((m) => (
                        <tr key={m.meter_id}>
                          <td className="py-2.5 pr-3 font-mono font-semibold">{m.meter_id}</td>
                          <td className="py-2.5 pr-3">{m.household_label || m.meter_type}</td>
                          <td className="py-2.5 pr-3">
                            <StatusBadge status={m.connection_status} />
                          </td>
                          <td className="py-2.5 pr-3">
                            <StatusBadge status={m.data_source} />
                          </td>
                          <td className="py-2.5">{formatTimestamp(m.last_communication_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="surface-card rounded-xl p-5">
              <h2 className="mb-3 text-base font-semibold">Latest Genuine Readings</h2>
              {latestReadings.length === 0 ? (
                <EmptyState
                  title="No genuine meter readings"
                  description="Import authorized household readings to inspect latest usage."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase">
                      <tr>
                        <th className="py-2 pr-3">Meter ID</th>
                        <th className="py-2 pr-3">Timestamp</th>
                        <th className="py-2 pr-3">Units (kWh)</th>
                        <th className="py-2">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                      {latestReadings.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 pr-3 font-mono font-semibold">{r.meter_id}</td>
                          <td className="py-2.5 pr-3">{formatTimestamp(r.recorded_at)}</td>
                          <td className="py-2.5 pr-3 font-semibold text-teal-600 dark:text-teal-400">
                            {r.units_kwh}
                          </td>
                          <td className="py-2.5">
                            <StatusBadge status={r.data_source} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
