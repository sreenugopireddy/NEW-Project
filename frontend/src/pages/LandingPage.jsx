import React from "react";
import { Link } from "react-router-dom";
import {
  Zap,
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
      <header className="sticky top-0 z-40 bg-white/85 dark:bg-navy-950/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <a href="#home">
            <Logo />
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#home" className="hover:text-sky-500 transition-colors">Home</a>
            <a href="#about" className="hover:text-sky-500 transition-colors">About</a>
            <a href="#features" className="hover:text-sky-500 transition-colors">Features</a>
            <a href="#how-it-works" className="hover:text-sky-500 transition-colors">How It Works</a>
            <a href="#benefits" className="hover:text-sky-500 transition-colors">Benefits</a>
            <a href="#technology" className="hover:text-sky-500 transition-colors">Technology</a>
            <a href="#contact" className="hover:text-sky-500 transition-colors">Contact</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-navy-800 text-slate-600 dark:text-slate-300"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              to="/login"
              className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors"
            >
              Login
            </Link>
            <Link
              to="/register"
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-sky-500 hover:bg-sky-600 text-white shadow-md shadow-sky-500/25 transition-colors"
            >
              Register
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="home" className="gradient-navy text-white relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(56,189,248,0.18),transparent_55%)]" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28 relative z-10 grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-semibold mb-6">
              <Zap className="w-3.5 h-3.5" />
              SmartGrid AI • Intelligent Utility Analytics
            </div>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.12]">
              Making Electricity Monitoring Smarter, Safer &amp; More Efficient.
            </h1>
            <p className="mt-6 text-lg text-slate-300 leading-relaxed max-w-xl">
              An intelligent electricity monitoring platform that analyses consumption patterns,
              identifies unusual usage and helps electricity officials investigate potential
              electricity theft.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-semibold shadow-lg shadow-sky-500/30 transition-all"
              >
                Access Portal <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white font-semibold transition-all"
              >
                Consumer Registration
              </Link>
            </div>
          </div>

          {/* Dashboard Preview (Clearly labelled as Demonstration Data) */}
          <div className="bg-navy-900/90 border border-white/15 rounded-2xl p-6 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-sky-400">
                  Dashboard Preview
                </span>
                <h3 className="text-base font-semibold text-white">Grid Consumption &amp; Anomaly Trend</h3>
              </div>
              <span className="px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-400/30 text-amber-300 text-[11px] font-semibold">
                Demonstration Data
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3 mb-5">
              <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                <p className="text-[11px] text-slate-400">Sample Feed</p>
                <p className="text-lg font-bold text-white mt-0.5">1,200 Rows</p>
              </div>
              <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                <p className="text-[11px] text-slate-400">ML Models</p>
                <p className="text-lg font-bold text-sky-400 mt-0.5">RF + IsoForest</p>
              </div>
              <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                <p className="text-[11px] text-slate-400">Role Portals</p>
                <p className="text-lg font-bold text-emerald-400 mt-0.5">3 Secure</p>
              </div>
            </div>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={DEMO_PREVIEW_DATA}>
                  <defs>
                    <linearGradient id="demoNormal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.5} />
                      <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0a1628",
                      borderColor: "#1e293b",
                      borderRadius: "10px",
                      color: "#fff",
                    }}
                  />
                  <Area type="monotone" dataKey="normal" stroke="#38bdf8" fill="url(#demoNormal)" name="Normal kWh (Demo)" />
                  <Area type="monotone" dataKey="flagged" stroke="#f59e0b" fillOpacity={0.15} fill="#f59e0b" name="Flagged kWh (Demo)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* About Section */}
      <section id="about" className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-sky-500">About SmartGrid AI</span>
            <h2 className="text-3xl font-bold mt-2">Transforming Utility Vigilance Through Machine Learning</h2>
            <p className="mt-4 text-slate-600 dark:text-slate-300 leading-relaxed">
              Non-technical losses and irregular electricity consumption cost utilities billions annually.
              SmartGrid AI combines structured meter reading management, automated data preprocessing, and
              dual machine learning pipelines (Random Forest &amp; Isolation Forest) to highlight anomalous
              usage patterns for human field inspection.
            </p>
            <div className="mt-6 space-y-3">
              {[
                "Software-only intelligent analytics — zero hardware dependencies",
                "Clear separation between synthetic demo data and public research schemas",
                "End-to-end case assignment from AI alert to officer field report",
              ].map((item) => (
                <div key={item} className="flex items-center gap-2.5 text-sm font-medium">
                  <CheckCircle2 className="w-5 h-5 text-sky-500 shrink-0" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="glass-card rounded-2xl p-6">
              <Cpu className="w-8 h-8 text-sky-500 mb-3" />
              <h3 className="font-semibold">Dual ML Engine</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Random Forest supervised classification paired with Isolation Forest anomaly scoring.
              </p>
            </div>
            <div className="glass-card rounded-2xl p-6">
              <ShieldCheck className="w-8 h-8 text-emerald-500 mb-3" />
              <h3 className="font-semibold">Role-Based Security</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Strict JWT authentication and backend RBAC for Admin, Officer, and Consumer portals.
              </p>
            </div>
            <div className="glass-card rounded-2xl p-6">
              <FileText className="w-8 h-8 text-amber-500 mb-3" />
              <h3 className="font-semibold">PDF &amp; CSV Reports</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Instant ReportLab PDF bills, investigation summaries, and Pandas CSV exports.
              </p>
            </div>
            <div className="glass-card rounded-2xl p-6">
              <Users className="w-8 h-8 text-indigo-500 mb-3" />
              <h3 className="font-semibold">Consumer Self-Service</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Consumers view personal usage charts, download demo bills, and track complaints.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="py-20 bg-white dark:bg-navy-900 border-y border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="text-xs font-bold uppercase tracking-wider text-sky-500">Platform Capabilities</span>
            <h2 className="text-3xl font-bold mt-2">Enterprise-Grade Modules</h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { icon: Activity, title: "AI Detection Center", desc: "Run ensemble, Random Forest, or Isolation Forest scans on meter readings with risk indicators." },
              { icon: Database, title: "Dataset & CSV Pipeline", desc: "Upload CSVs, detect duplicates, handle missing values, and inspect dataset schemas." },
              { icon: BarChart3, title: "Interactive Analytics", desc: "Real-time database-backed KPIs, monthly consumption charts, and alert trends." },
              { icon: ShieldCheck, title: "Investigation Workflow", desc: "Assign suspicious alerts to field officers, track statuses, and upload inspection evidence." },
              { icon: FileText, title: "Demonstration Billing", desc: "Generate tariff-based demonstration bills with downloadable PDF invoices." },
              { icon: Lock, title: "Audit & Notifications", desc: "Full activity logging and instant notifications for alerts, assignments, and complaints." },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="p-6 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 hover:border-sky-400/50 transition-colors">
                  <div className="w-11 h-11 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center mb-4">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-semibold text-lg">{f.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="text-xs font-bold uppercase tracking-wider text-sky-500">Workflow</span>
          <h2 className="text-3xl font-bold mt-2">How SmartGrid AI Works</h2>
        </div>
        <div className="grid md:grid-cols-4 gap-6">
          {[
            { step: "01", title: "Ingest Readings", desc: "Record meter readings manually or import validated CSV datasets." },
            { step: "02", title: "Extract Features", desc: "Compute % change, historical averages, variability, and load ratios." },
            { step: "03", title: "ML Scoring", desc: "Random Forest & Isolation Forest flag anomalous usage patterns." },
            { step: "04", title: "Field Verification", desc: "Officers inspect assigned cases, record notes, and close investigations." },
          ].map((item) => (
            <div key={item.step} className="glass-card rounded-2xl p-6 relative">
              <span className="text-3xl font-extrabold text-sky-500/25">{item.step}</span>
              <h3 className="font-semibold text-lg mt-2">{item.title}</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Benefits & Technology */}
      <section id="benefits" className="py-20 bg-white dark:bg-navy-900 border-y border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-2 gap-12">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-sky-500">Benefits</span>
            <h2 className="text-3xl font-bold mt-2">Why Utilities Choose SmartGrid AI</h2>
            <ul className="mt-6 space-y-4 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex gap-3"><CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" /> Reduces manual audit effort by prioritizing high-risk anomalies.</li>
              <li className="flex gap-3"><CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" /> Protects consumer privacy with strict role-scoped API access.</li>
              <li className="flex gap-3"><CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" /> Transparent contributing indicators explain why a case was flagged.</li>
              <li className="flex gap-3"><CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" /> Runs 100% locally offline with zero external cloud lock-in.</li>
            </ul>
          </div>

          <div id="technology">
            <span className="text-xs font-bold uppercase tracking-wider text-sky-500">Technology Stack</span>
            <h2 className="text-3xl font-bold mt-2">Modern Full-Stack Architecture</h2>
            <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm font-medium">
              {[
                "React 18 + Vite",
                "Tailwind CSS",
                "Recharts",
                "Python Flask",
                "SQLAlchemy ORM",
                "JWT Auth",
                "Scikit-Learn",
                "Random Forest",
                "Isolation Forest",
                "Pandas & NumPy",
                "ReportLab PDF",
                "Pytest & Vitest",
              ].map((tech) => (
                <div key={tech} className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-center">
                  {tech}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Contact & Footer */}
      <footer id="contact" className="gradient-navy text-slate-300 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid md:grid-cols-3 gap-10">
          <div>
            <Logo lightText />
            <p className="text-sm text-slate-400 mt-3">
              Making Electricity Monitoring Smarter, Safer &amp; More Efficient.
            </p>
          </div>
          <div className="space-y-2 text-sm">
            <h4 className="font-semibold text-white mb-3">Quick Links</h4>
            <div><Link to="/login" className="hover:text-sky-400">Portal Login</Link></div>
            <div><Link to="/register" className="hover:text-sky-400">Consumer Registration</Link></div>
            <div><a href="#features" className="hover:text-sky-400">Platform Features</a></div>
          </div>
          <div className="space-y-2 text-sm">
            <h4 className="font-semibold text-white mb-3">Contact &amp; Support</h4>
            <p className="flex items-center gap-2"><Mail className="w-4 h-4 text-sky-400" /> support@smartgrid.ai</p>
            <p className="flex items-center gap-2"><Phone className="w-4 h-4 text-sky-400" /> +91-1800-555-GRID</p>
            <p className="flex items-center gap-2"><MapPin className="w-4 h-4 text-sky-400" /> SmartGrid Analytics Lab</p>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10 pt-6 border-t border-white/10 text-xs text-slate-500 flex flex-wrap justify-between gap-2">
          <span>© 2026 SmartGrid AI — Smart Electricity Theft Detection System.</span>
          <span>Academic &amp; Demonstration Software Platform</span>
        </div>
      </footer>
    </div>
  );
}
