import React, { useEffect, useState } from "react";
import {
  Users,
  Zap,
  ShieldCheck,
  AlertTriangle,
  Clock,
  IndianRupee,
  Loader2,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import PageHeader from "../../components/ui/PageHeader";
import StatusBadge from "../../components/ui/StatusBadge";
import EmptyState from "../../components/ui/EmptyState";
import api from "../../services/api";

const PIE_COLORS = ["#0d9488", "#e11d48"];

export default function AdminOverview() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get("/reports/dashboard-stats")
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.error || "Failed to load dashboard metrics."))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-7 h-7 animate-spin text-sky-600" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm">
        {error}
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const cards = [
    { label: "Total Consumers", value: kpis.total_consumers ?? 0, icon: Users },
    { label: "Total Units (kWh)", value: (kpis.total_units ?? 0).toLocaleString(), icon: Zap },
    { label: "Normal Detections", value: kpis.normal_consumers ?? 0, icon: ShieldCheck },
    { label: "Suspicious Cases", value: kpis.suspicious_cases ?? 0, icon: AlertTriangle },
    { label: "Pending Investigations", value: kpis.pending_investigations ?? 0, icon: Clock },
    { label: "Demo Billing Total", value: `₹${(kpis.total_billing_amount ?? 0).toLocaleString()}`, icon: IndianRupee },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Grid Operations Overview"
        description="Live database metrics across registered consumers, meter readings, ML detections, and investigations."
        breadcrumbs={[{ label: "Admin" }, { label: "Dashboard" }]}
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="surface-card rounded-xl p-4">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-medium">{c.label}</span>
                <Icon className="w-4 h-4 text-sky-600" />
              </div>
              <p className="text-xl font-bold mt-2 text-slate-900 dark:text-white">{c.value}</p>
            </div>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 surface-card rounded-xl p-5">
          <h3 className="font-semibold text-sm mb-4">Monthly Electricity Consumption (kWh)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthly_consumption || []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Bar dataKey="units" fill="#0284c7" radius={[4, 4, 0, 0]} name="Units (kWh)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card rounded-xl p-5">
          <h3 className="font-semibold text-sm mb-4">Classification Distribution</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data?.classification_split || []}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={78}
                  paddingAngle={3}
                >
                  {(data?.classification_split || []).map((entry, idx) => (
                    <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Trends & Alerts Row */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="surface-card rounded-xl p-5">
          <h3 className="font-semibold text-sm mb-4">Consumption Trend</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.monthly_consumption || []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Line type="monotone" dataKey="units" stroke="#0d9488" strokeWidth={2} dot={{ r: 3.5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card rounded-xl p-5">
          <h3 className="font-semibold text-sm mb-4">Monthly Suspicious Alerts</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthly_alerts || []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="alerts" fill="#e11d48" radius={[4, 4, 0, 0]} name="Suspicious Alerts" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Tables */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="surface-card rounded-xl p-5">
          <h3 className="font-semibold text-sm mb-3">Recent Detection Results</h3>
          {(data?.recent_detections || []).length === 0 ? (
            <EmptyState title="No detections yet" description="Run a scan in the AI Detection Center to populate results." />
          ) : (
            <div className="space-y-2 text-xs">
              {data.recent_detections.map((d) => (
                <div key={d.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200/70 dark:border-slate-800">
                  <div>
                    <span className="font-semibold">{d.consumer_id}</span> — {d.consumer_name}
                    <p className="text-slate-500">{d.model_used} • Score: {d.anomaly_score}</p>
                  </div>
                  <StatusBadge status={d.prediction} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="surface-card rounded-xl p-5">
          <h3 className="font-semibold text-sm mb-3">Recent Activity Logs</h3>
          {(data?.recent_activities || []).length === 0 ? (
            <EmptyState title="No activity logs" description="System events will appear here." />
          ) : (
            <div className="space-y-2 text-xs">
              {data.recent_activities.map((a) => (
                <div key={a.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200/70 dark:border-slate-800">
                  <div className="flex justify-between font-semibold">
                    <span>{a.action}</span>
                    <span className="text-slate-400">{a.actor_name}</span>
                  </div>
                  <p className="text-slate-500 mt-0.5">{a.details}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
