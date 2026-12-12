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
import api from "../../services/api";

const PIE_COLORS = ["#10b981", "#f43f5e"];

export default function AdminOverview() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get("/reports/dashboard-stats")
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-sky-500" />
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const cards = [
    { label: "Total Consumers", value: kpis.total_consumers ?? 0, icon: Users, color: "text-sky-500 bg-sky-500/10" },
    { label: "Total Units (kWh)", value: (kpis.total_units ?? 0).toLocaleString(), icon: Zap, color: "text-indigo-500 bg-indigo-500/10" },
    { label: "Normal Detections", value: kpis.normal_consumers ?? 0, icon: ShieldCheck, color: "text-emerald-500 bg-emerald-500/10" },
    { label: "Suspicious Cases", value: kpis.suspicious_cases ?? 0, icon: AlertTriangle, color: "text-rose-500 bg-rose-500/10" },
    { label: "Pending Investigations", value: kpis.pending_investigations ?? 0, icon: Clock, color: "text-amber-500 bg-amber-500/10" },
    { label: "Total Demo Billing", value: `₹${(kpis.total_billing_amount ?? 0).toLocaleString()}`, icon: IndianRupee, color: "text-teal-500 bg-teal-500/10" },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="glass-card rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{c.label}</span>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${c.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <p className="text-2xl font-bold mt-2">{c.value}</p>
            </div>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-card rounded-2xl p-5">
          <h3 className="font-semibold text-sm mb-4">Monthly Electricity Consumption (kWh)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthly_consumption || []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Bar dataKey="units" fill="#0ea5e9" radius={[6, 6, 0, 0]} name="Units (kWh)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <h3 className="font-semibold text-sm mb-4">Normal vs Suspicious Classification</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data?.classification_split || []}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={4}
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
        <div className="glass-card rounded-2xl p-5">
          <h3 className="font-semibold text-sm mb-4">Consumption Trend</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.monthly_consumption || []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Line type="monotone" dataKey="units" stroke="#38bdf8" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <h3 className="font-semibold text-sm mb-4">Monthly Suspicious Alerts</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthly_alerts || []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="alerts" fill="#f43f5e" radius={[6, 6, 0, 0]} name="Suspicious Alerts" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Tables */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="glass-card rounded-2xl p-5">
          <h3 className="font-semibold text-sm mb-3">Recent Detection Results</h3>
          <div className="space-y-2.5 text-xs">
            {(data?.recent_detections || []).map((d) => (
              <div key={d.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200/70 dark:border-slate-800">
                <div>
                  <span className="font-semibold">{d.consumer_id}</span> — {d.consumer_name}
                  <p className="text-slate-500">{d.model_used} • Score: {d.anomaly_score}</p>
                </div>
                <span className={`px-2 py-1 rounded-md font-semibold ${d.prediction === "Suspicious" ? "bg-rose-500/15 text-rose-500" : "bg-emerald-500/15 text-emerald-500"}`}>
                  {d.prediction}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <h3 className="font-semibold text-sm mb-3">Recent Activity Logs</h3>
          <div className="space-y-2.5 text-xs">
            {(data?.recent_activities || []).map((a) => (
              <div key={a.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200/70 dark:border-slate-800">
                <div className="flex justify-between font-semibold">
                  <span>{a.action}</span>
                  <span className="text-slate-400">{a.actor_name}</span>
                </div>
                <p className="text-slate-500 mt-0.5">{a.details}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
