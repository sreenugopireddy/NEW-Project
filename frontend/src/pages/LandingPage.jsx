import React from "react";
import { Link } from "react-router-dom";
import {
  ShieldCheck,
  Activity,
  Cpu,
  FileText,
  Users,
  ArrowRight,
  CheckCircle2,
  BarChart3,
  Database,
  Lock,
  Mail,
  Phone,
  MapPin,
  Sun,
  Moon,
} from "lucide-react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from "recharts";
import Logo from "../components/Logo";
import { useTheme } from "../context/ThemeContext";

const DEMO_PREVIEW_DATA = [
  { month: "May", normal: 4200, flagged: 380 },
  { month: "Jun", normal: 4450, flagged: 410 },
  { month: "Jul", normal: 4680, flagged: 290 },
  { month: "Aug", normal: 4510, flagged: 520 },
  { month: "Sep", normal: 4890, flagged: 340 },
  { month: "Oct", normal: 5120, flagged: 260 },
];

export default function LandingPage() {
  const { dark, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-navy-950 text-slate-900 dark:text-slate-100">
      {/* Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white dark:bg-navy-950 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <a href="#home"><Logo /></a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#home" className="hover:text-sky-600 transition-colors">Home</a>
            <a href="#about" className="hover:text-sky-600 transition-colors">About</a>
            <a href="#features" className="hover:text-sky-600 transition-colors">Features</a>
            <a href="#how-it-works" className="hover:text-sky-600 transition-colors">How It Works</a>
            <a href="#benefits" className="hover:text-sky-600 transition-colors">Benefits</a>
            <a href="#technology" className="hover:text-sky-600 transition-colors">Technology</a>
            <a href="#contact" className="hover:text-sky-600 transition-colors">Contact</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-navy-800 text-slate-600 dark:text-slate-300"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              to="/login"
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-800"
            >
              Login
            </Link>
            <Link
              to="/register"
              className="px-4 py-2 rounded-lg text-sm font-medium bg-sky-600 hover:bg-sky-700 text-white"
            >
              Register
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="home" className="navy-header text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-24 grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-400 mb-3">
              SmartGrid AI • Utility Analytics Platform
            </p>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-tight">
              Making Electricity Monitoring Smarter, Safer &amp; More Efficient.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              An intelligent electricity monitoring platform that analyses consumption patterns,
              identifies unusual usage and helps electricity officials investigate potential
              electricity theft.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-medium text-sm"
              >
                Access Portal <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-white/20 hover:bg-white/10 text-white font-medium text-sm"
              >
                Consumer Registration
              </Link>
            </div>
          </div>

          <div className="bg-navy-900 border border-slate-700 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <span className="text-xs font-medium text-sky-400">Sample Analytics Preview</span>
                <h3 className="text-base font-semibold text-white">Grid Consumption &amp; Anomaly Trend</h3>
              </div>
              <span className="px-2.5 py-1 rounded bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11px] font-medium">
                Demonstration Data
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3 mb-5">
              <div className="bg-navy-950 rounded-lg p-3 border border-slate-800">
                <p className="text-[11px] text-slate-400">Sample Dataset</p>
                <p className="text-base font-semibold text-white mt-0.5">1,200 Rows</p>
              </div>
              <div className="bg-navy-950 rounded-lg p-3 border border-slate-800">
                <p className="text-[11px] text-slate-400">ML Pipelines</p>
                <p className="text-base font-semibold text-sky-400 mt-0.5">RF + IsoForest</p>
              </div>
              <div className="bg-navy-950 rounded-lg p-3 border border-slate-800">
                <p className="text-[11px] text-slate-400">Portals</p>
                <p className="text-base font-semibold text-teal-400 mt-0.5">3 Roles</p>
              </div>
            </div>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={DEMO_PREVIEW_DATA}>
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0a1628",
                      borderColor: "#334155",
                      borderRadius: "8px",
                      color: "#fff",
                    }}
                  />
                  <Area type="monotone" dataKey="normal" stroke="#0ea5e9" fill="#0ea5e9" fillOpacity={0.2} name="Normal kWh (Demo)" />
                  <Area type="monotone" dataKey="flagged" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.15} name="Flagged kWh (Demo)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* About Section */}
      <section id="about" className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-sky-600">About SmartGrid AI</span>
            <h2 className="text-3xl font-bold mt-2">Structured Utility Vigilance Through Machine Learning</h2>
            <p className="mt-4 text-slate-600 dark:text-slate-300 leading-relaxed text-sm sm:text-base">
              SmartGrid AI combines meter reading management, automated CSV preprocessing, and dual
              machine learning models (Random Forest and Isolation Forest) to highlight irregular
              consumption patterns for human field inspection.
            </p>
            <div className="mt-6 space-y-3">
              {[
                "Software-only analytics platform — no physical sensor hardware required",
                "Clear separation between synthetic demo data and public research schemas",
                "Complete audit trail from AI alert to field inspection report",
              ].map((item) => (
                <div key={item} className="flex items-center gap-2.5 text-sm font-medium">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="surface-card rounded-xl p-5">
              <Cpu className="w-6 h-6 text-sky-600 mb-3" />
              <h3 className="font-semibold text-sm">Dual ML Engine</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Random Forest classification paired with Isolation Forest anomaly scoring.
              </p>
            </div>
            <div className="surface-card rounded-xl p-5">
              <ShieldCheck className="w-6 h-6 text-teal-600 mb-3" />
              <h3 className="font-semibold text-sm">Role-Based Access</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                JWT authentication, email verification, and backend RBAC for all 3 roles.
              </p>
            </div>
            <div className="surface-card rounded-xl p-5">
              <FileText className="w-6 h-6 text-amber-600 mb-3" />
              <h3 className="font-semibold text-sm">PDF &amp; CSV Reports</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                ReportLab PDF invoices and Pandas CSV exports for audits and records.
              </p>
            </div>
            <div className="surface-card rounded-xl p-5">
              <Users className="w-6 h-6 text-indigo-600 mb-3" />
              <h3 className="font-semibold text-sm">Consumer Portal</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Consumers view personal readings, download bills, and track complaints.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-16 bg-white dark:bg-navy-900 border-y border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <span className="text-xs font-semibold uppercase tracking-wider text-sky-600">Platform Modules</span>
            <h2 className="text-2xl sm:text-3xl font-bold mt-1">Core Capabilities</h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              { icon: Activity, title: "AI Detection Center", desc: "Run ensemble, Random Forest, or Isolation Forest scans on meter readings with risk indicators." },
              { icon: Database, title: "Dataset & CSV Pipeline", desc: "Upload CSVs, detect duplicates, handle missing values, and inspect dataset schemas." },
              { icon: BarChart3, title: "Database Analytics", desc: "Real SQLite-backed KPIs, monthly consumption charts, and alert trends." },
              { icon: ShieldCheck, title: "Investigation Workflow", desc: "Assign suspicious alerts to field officers, track statuses, and upload evidence." },
              { icon: FileText, title: "Demonstration Billing", desc: "Generate tariff-based demonstration bills with downloadable PDF invoices." },
              { icon: Lock, title: "Security & Audit Logs", desc: "Rate-limited auth, SMTP password resets, email verification, and full activity logs." },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="p-5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
                  <Icon className="w-5 h-5 text-sky-600 mb-3" />
                  <h3 className="font-semibold text-base">{f.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="text-xs font-semibold uppercase tracking-wider text-sky-600">Workflow</span>
          <h2 className="text-2xl sm:text-3xl font-bold mt-1">How SmartGrid AI Works</h2>
        </div>
        <div className="grid md:grid-cols-4 gap-5">
          {[
            { step: "01", title: "Ingest Readings", desc: "Record meter readings manually or import validated CSV datasets." },
            { step: "02", title: "Extract Features", desc: "Compute % change, historical averages, variability, and load ratios." },
            { step: "03", title: "ML Scoring", desc: "Random Forest & Isolation Forest flag anomalous usage patterns." },
            { step: "04", title: "Field Verification", desc: "Officers inspect assigned cases, record findings, and close investigations." },
          ].map((item) => (
            <div key={item.step} className="surface-card rounded-xl p-5">
              <span className="text-xs font-bold text-sky-600">STEP {item.step}</span>
              <h3 className="font-semibold text-base mt-1.5">{item.title}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Benefits & Technology */}
      <section id="benefits" className="py-16 bg-white dark:bg-navy-900 border-y border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-2 gap-12">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-sky-600">Benefits</span>
            <h2 className="text-2xl font-bold mt-1">Operational Advantages</h2>
            <ul className="mt-5 space-y-3 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex gap-2.5"><CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" /> Prioritizes field inspections using multi-feature anomaly scoring.</li>
              <li className="flex gap-2.5"><CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" /> Protects consumer privacy with strict role-scoped API access.</li>
              <li className="flex gap-2.5"><CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" /> Explains every flagged alert with transparent contributing indicators.</li>
              <li className="flex gap-2.5"><CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" /> Runs locally offline with SQLite and Joblib model persistence.</li>
            </ul>
          </div>
          <div id="technology">
            <span className="text-xs font-semibold uppercase tracking-wider text-sky-600">Technology Stack</span>
            <h2 className="text-2xl font-bold mt-1">Architecture Components</h2>
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-medium">
              {[
                "React 18 + Vite",
                "Tailwind CSS",
                "Recharts",
                "Python Flask",
                "SQLAlchemy ORM",
                "JWT + SMTP Auth",
                "Scikit-Learn",
                "Random Forest",
                "Isolation Forest",
                "Pandas & NumPy",
                "ReportLab PDF",
                "Pytest & Vitest",
              ].map((tech) => (
                <div key={tech} className="px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-center">
                  {tech}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer id="contact" className="navy-header text-slate-300 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid md:grid-cols-3 gap-8">
          <div>
            <Logo lightText />
            <p className="text-xs text-slate-400 mt-3">
              Making Electricity Monitoring Smarter, Safer &amp; More Efficient.
            </p>
          </div>
          <div className="space-y-2 text-xs">
            <h4 className="font-semibold text-white mb-2">Portal Links</h4>
            <div><Link to="/login" className="hover:text-sky-400">Portal Login</Link></div>
            <div><Link to="/register" className="hover:text-sky-400">Consumer Registration</Link></div>
            <div><a href="#features" className="hover:text-sky-400">Platform Features</a></div>
          </div>
          <div className="space-y-2 text-xs">
            <h4 className="font-semibold text-white mb-2">Contact</h4>
            <p className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-sky-400" /> support@smartgrid.ai</p>
            <p className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-sky-400" /> +91-1800-555-GRID</p>
            <p className="flex items-center gap-2"><MapPin className="w-3.5 h-3.5 text-sky-400" /> SmartGrid Analytics Lab</p>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 pt-6 border-t border-white/10 text-xs text-slate-500 flex flex-wrap justify-between gap-2">
          <span>© 2026 SmartGrid AI — Smart Electricity Theft Detection System.</span>
          <span>B.Tech Final-Year Software Engineering Project</span>
        </div>
      </footer>
    </div>
  );
}
