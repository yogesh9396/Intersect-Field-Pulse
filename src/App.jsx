import { useState, useMemo, useEffect } from "react";
import {
  MapPin, Phone, TrendingUp, TrendingDown, AlertTriangle, CheckCircle2,
  ShieldCheck, ShieldAlert, ChevronLeft, Camera, QrCode, UserCheck, Search,
  IndianRupee, Store, CheckSquare, Square, Route, Navigation, Activity,
  LayoutDashboard, Smartphone, WifiOff, RefreshCw, Flame, Sparkles,
} from "lucide-react";
import appData from "./data/appData.json";

const STORAGE_KEY = "intersect_bdm_pulse_visits_v2";

// --- Helper Functions (from field-pulse) ---
const formatINR = (val) => {
  if (!val && val !== 0) return "₹0";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(val);
};

const formatDist = (meters) => {
  if (!meters) return "0 m";
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
};

const segmentStyle = {
  "At Risk": "bg-red-50 text-red-700 border-red-200",
  VIP: "bg-purple-50 text-purple-700 border-purple-200",
  Active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Quiet: "bg-slate-100 text-slate-600 border-slate-200",
};

const trustBadge = {
  High: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Medium: "bg-amber-50 text-amber-700 border-amber-200",
  Low: "bg-red-50 text-red-700 border-red-200",
};

function computeTrustProfile(outlet) {
  const visits = outlet.recentVisits || [];
  let score = 100;
  const flags = [];

  if (outlet.nearbyCount > 0) {
    score -= 18;
    flags.push(`Same-wall cluster (${outlet.nearbyCount} within 100m)`);
  }
  const ghostVisits = visits.filter((v) => v.duration !== null && v.duration > 0 && v.duration < 5).length;
  if (ghostVisits > 0) {
    score -= ghostVisits * 15;
    flags.push(`${ghostVisits} quick (<5 min) check-in${ghostVisits > 1 ? "s" : ""}`);
  }
  const noDuration = visits.filter((v) => !v.duration).length;
  if (noDuration > 0) {
    score -= noDuration * 8;
    flags.push(`${noDuration} log${noDuration > 1 ? "s" : ""} missing duration`);
  }
  if (outlet.visitCount >= 2 && outlet.lastVal === 0 && outlet.prevVal === 0) {
    score -= 15;
    flags.push("Repeated visits with ₹0 billing");
  }
  score = Math.max(15, Math.min(100, score));
  const level = score >= 80 ? "High" : score >= 55 ? "Medium" : "Low";
  return { score, level, flags };
}

function getChecklistForOutlet(outlet) {
  return [
    { id: "stock", label: `Verify ${outlet.type} hero SKU stock & display` },
    { id: "posm", label: "Check branding / POSM visibility on counter" },
    { id: "price", label: "Confirm competitor scheme & pricing parity" },
    { id: "credit", label: outlet.creditDays === 0 ? "Confirm COD readiness" : `Review ${outlet.creditDays}-day credit balance` },
    { id: "order", label: "Pitch next replenishment / focus model order" },
  ];
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return 500;
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function buildSmartRoute(outlets) {
  const pool = [...outlets].slice(0, 12);
  if (pool.length === 0) return [];
  const route = [{ ...pool.shift(), legDist: 0 }];
  while (pool.length > 0) {
    const last = route[route.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    pool.forEach((o, idx) => {
      const d = haversineMeters(last.lat, last.lng, o.lat, o.lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    const [next] = pool.splice(bestIdx, 1);
    route.push({ ...next, legDist: bestDist });
  }
  return route;
}

export default function App() {
  const [viewMode, setViewMode] = useState("BDM");
  const [beatTab, setBeatTab] = useState("PRIORITY");
  const [selectedBdmCode, setSelectedBdmCode] = useState(appData.bdms[0]?.code || "");
  const [selectedOutlet, setSelectedOutlet] = useState(null);
  const [segmentFilter, setSegmentFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [offlineMode, setOfflineMode] = useState(false);

  const [savedVisits, setSavedVisits] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    } catch {
      return [];
    }
  });

  const [checkedItems, setCheckedItems] = useState({});
  const [verifyMethod, setVerifyMethod] = useState("QR");
  const [verified, setVerified] = useState(false);
  const [orderAmount, setOrderAmount] = useState("");
  const [paymentCollected, setPaymentCollected] = useState(false);
  const [note, setNote] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(savedVisits));
  }, [savedVisits]);

  const enrichedOutlets = useMemo(() => {
    return appData.outlets.map((o) => ({
      ...o,
      trust: computeTrustProfile(o),
    }));
  }, []);

  const activeBdm = useMemo(
    () => appData.bdms.find((b) => b.code === selectedBdmCode) || appData.bdms[0],
    [selectedBdmCode]
  );

  const territoryOutlets = useMemo(() => {
    return enrichedOutlets
      .filter((o) => o.town === activeBdm?.territory)
      .sort((a, b) => b.priorityScore - a.priorityScore);
  }, [enrichedOutlets, activeBdm]);

  const smartRoute = useMemo(() => buildSmartRoute(territoryOutlets), [territoryOutlets]);
  const totalRouteMeters = useMemo(
    () => smartRoute.reduce((s, r) => s + (r.legDist || 0), 0),
    [smartRoute]
  );

  const filteredOutlets = useMemo(() => {
    return territoryOutlets.filter((o) => {
      if (segmentFilter !== "All" && o.segment !== segmentFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        return (
          o.name.toLowerCase().includes(q) ||
          o.code.toLowerCase().includes(q) ||
          o.owner.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [territoryOutlets, segmentFilter, searchQuery]);

  const managerStats = useMemo(() => {
    const byTerritory = {};
    let totalRevAtRisk = 0;
    let totalSameWall = 0;
    let totalLowTrust = 0;

    enrichedOutlets.forEach((o) => {
      if (!byTerritory[o.town]) {
        byTerritory[o.town] = {
          town: o.town,
          outlets: 0,
          atRisk: 0,
          revAtRisk: 0,
          sameWall: 0,
          lowTrust: 0,
          lastBilling: 0,
        };
      }
      const t = byTerritory[o.town];
      t.outlets++;
      t.lastBilling += o.lastVal;
      if (o.segment === "At Risk") {
        t.atRisk++;
        const riskVal = o.prevVal || Math.round(o.total6m / Math.max(o.activeMonths, 1));
        t.revAtRisk += riskVal;
        totalRevAtRisk += riskVal;
      }
      if (o.nearbyCount > 0) {
        t.sameWall++;
        totalSameWall++;
      }
      if (o.trust.level === "Low") {
        t.lowTrust++;
        totalLowTrust++;
      }
    });

    const territories = Object.values(byTerritory).sort((a, b) => b.revAtRisk - a.revAtRisk);
    const anomalies = enrichedOutlets
      .filter((o) => o.trust.level === "Low" || (o.nearbyCount > 0 && o.segment === "At Risk"))
      .sort((a, b) => a.trust.score - b.trust.score)
      .slice(0, 8);

    return { totalRevAtRisk, totalSameWall, totalLowTrust, territories, anomalies };
  }, [enrichedOutlets]);

  const bdmStats = useMemo(() => {
    const atRisk = territoryOutlets.filter((o) => o.segment === "At Risk").length;
    const sameWall = territoryOutlets.filter((o) => o.nearbyCount > 0).length;
    const loggedToday = savedVisits.filter((v) => v.bdmCode === activeBdm?.code).length;
    return { total: territoryOutlets.length, atRisk, sameWall, loggedToday };
  }, [territoryOutlets, savedVisits, activeBdm]);

  const pendingSyncCount = savedVisits.filter((v) => !v.synced).length;

  const openOutlet = (outlet) => {
    setSelectedOutlet(outlet);
    setCheckedItems({});
    setVerifyMethod(outlet.nearbyCount > 0 ? "QR" : "Photo");
    setVerified(false);
    setOrderAmount("");
    setPaymentCollected(false);
    setNote("");
  };

  const handleSaveVisit = () => {
    if (!selectedOutlet || !activeBdm) return;
    const checklist = getChecklistForOutlet(selectedOutlet);
    const completedCount = checklist.filter((i) => checkedItems[i.id]).length;
    const newVisit = {
      id: `LV-${Date.now()}`,
      bdmCode: activeBdm.code,
      bdmName: activeBdm.name,
      outletCode: selectedOutlet.code,
      outletName: selectedOutlet.name,
      date: new Date().toISOString().slice(0, 10),
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      checklistDone: `${completedCount}/${checklist.length}`,
      verifyMethod,
      verified,
      orderAmount: Number(orderAmount) || 0,
      paymentCollected,
      note,
      synced: !offlineMode,
    };
    setSavedVisits([newVisit, ...savedVisits]);
    setToast(
      offlineMode
        ? `Saved offline for ${selectedOutlet.name} (queued for sync)`
        : `Verified visit synced for ${selectedOutlet.name}`
    );
    setSelectedOutlet(null);
    setTimeout(() => setToast(""), 3000);
  };

  const syncQueueNow = () => {
    setSavedVisits((prev) => prev.map((v) => ({ ...v, synced: true })));
    setToast(`Synced ${pendingSyncCount} offline visit log(s) to HQ`);
    setTimeout(() => setToast(""), 3000);
  };

  const container = "max-w-[1440px] mx-auto px-8";
  const card = "bg-white rounded-2xl border border-slate-200 shadow-sm";
  const focusRing =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 focus-visible:ring-offset-2";
  const cardButton = `${card} ${focusRing} text-left transition duration-200 hover:shadow-md hover:-translate-y-0.5 hover:border-violet-300`;
  const pill = "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap";
  const eyebrow = "text-xs font-semibold uppercase tracking-wider text-slate-500";
  const primaryCta = `${focusRing} inline-flex items-center justify-center gap-2 rounded-full bg-violet-700 hover:bg-violet-800 text-white font-semibold shadow-sm hover:shadow-md transition duration-200`;
  const field = "w-full rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 transition focus:outline-none focus:border-violet-600 focus:ring-4 focus:ring-violet-600/10";

  if (selectedOutlet) {
    const checklist = getChecklistForOutlet(selectedOutlet);
    const maxMonthVal = Math.max(
      ...appData.months.map((m) => selectedOutlet.billing[m]?.value || 0),
      1
    );
    const outletSavedVisits = savedVisits.filter((v) => v.outletCode === selectedOutlet.code);
    const needsSameWallVerify = selectedOutlet.nearbyCount > 0;
    const trust = selectedOutlet.trust || computeTrustProfile(selectedOutlet);

    return (
      <div className="min-h-screen bg-[#F8F7FC] text-slate-900 pb-16">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200">
          <div className={`${container} h-20 flex items-center gap-5`}>
            <button
              onClick={() => setSelectedOutlet(null)}
              aria-label="Back"
              className={`${focusRing} h-10 w-10 shrink-0 grid place-items-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-violet-300 transition`}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-bold tracking-tight truncate">{selectedOutlet.name}</h1>
              <p className="text-sm text-slate-500 truncate">
                {selectedOutlet.code} • {selectedOutlet.type} • {selectedOutlet.town}
              </p>
            </div>
            <span className={`${pill} px-3 py-1 ${segmentStyle[selectedOutlet.segment]}`}>
              {selectedOutlet.segment}
            </span>
            <button onClick={handleSaveVisit} className={`${primaryCta} shrink-0 px-6 py-3 text-sm`}>
              <CheckCircle2 className="w-4 h-4" />
              {offlineMode ? "Save to Offline Queue" : "Save & Verify Visit Log"}
            </button>
          </div>
        </header>

        <div className={`${container} pt-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start`}>
          <div className="lg:col-span-5 space-y-6">
            <div className={`rounded-2xl p-6 border shadow-sm ${trustBadge[trust.level]}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  {trust.level === "High" ? (
                    <ShieldCheck className="w-6 h-6" />
                  ) : (
                    <ShieldAlert className="w-6 h-6" />
                  )}
                  <span className="text-lg font-bold tracking-tight tabular-nums">
                    Visit Trust Score: {trust.score}/100
                  </span>
                </div>
                <span className="text-xs font-bold uppercase tracking-wider">{trust.level}</span>
              </div>
              {trust.flags.length > 0 ? (
                <ul className="mt-4 space-y-2 text-sm">
                  {trust.flags.map((f, idx) => (
                    <li key={idx} className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" /> {f}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm mt-3">Clean visit history. Standard verification applies.</p>
              )}
            </div>

            <div className={`${card} p-6`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className={eyebrow}>Counter Prep</p>
                  <p className="text-lg font-bold tracking-tight mt-1.5">{selectedOutlet.owner}</p>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Credit: {selectedOutlet.creditDays === 0 ? "COD" : `${selectedOutlet.creditDays} days`}
                  </p>
                </div>
                <a
                  href={`tel:${selectedOutlet.phone}`}
                  className={`${focusRing} flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-violet-300 hover:text-violet-700 transition`}
                >
                  <Phone className="w-4 h-4" /> Call
                </a>
              </div>

              <div className="grid grid-cols-3 gap-3 mt-6">
                <div className="bg-slate-50 rounded-xl p-4">
                  <p className="text-xs text-slate-500 tabular-nums">{appData.lastMonth}</p>
                  <p className="text-xl font-bold tracking-tight tabular-nums mt-1">{formatINR(selectedOutlet.lastVal)}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-4">
                  <p className="text-xs text-slate-500 tabular-nums">{appData.prevMonth}</p>
                  <p className="text-xl font-bold tracking-tight tabular-nums mt-1">{formatINR(selectedOutlet.prevVal)}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-4">
                  <p className="text-xs text-slate-500">MoM Trend</p>
                  <p className={`text-xl font-bold tracking-tight tabular-nums mt-1 flex items-center gap-1 ${selectedOutlet.momPct >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                    {selectedOutlet.momPct >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                    {selectedOutlet.momPct}%
                  </p>
                </div>
              </div>

              <div className="mt-6">
                <p className="text-xs font-medium text-slate-500 mb-3">6-Month Billing Trend</p>
                <div className="flex items-end gap-3 h-32">
                  {appData.months.map((m) => {
                    const val = selectedOutlet.billing[m]?.value || 0;
                    const hPct = Math.max((val / maxMonthVal) * 100, val > 0 ? 12 : 4);
                    return (
                      <div key={m} className="flex-1 h-full flex flex-col items-center justify-end gap-2">
                        <div
                          className={`w-full rounded-t-lg transition-colors ${val > 0 ? "bg-violet-600 hover:bg-violet-700" : "bg-slate-200"}`}
                          style={{ height: `${hPct}%` }}
                          title={`${m}: ${formatINR(val)}`}
                        />
                        <span className="text-xs text-slate-500 tabular-nums">{m.slice(5)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {(outletSavedVisits.length > 0 || (selectedOutlet.recentVisits || []).length > 0) && (
              <div className={`${card} p-6`}>
                <p className={`${eyebrow} mb-4`}>Recent Visits</p>
                <div className="space-y-3">
                  {outletSavedVisits.map((v) => (
                    <div key={v.id} className="text-sm bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                      <div className="flex justify-between gap-3 font-semibold text-emerald-800">
                        <span className="tabular-nums">Today • {v.time} {!v.synced ? "(Offline Queue)" : "(Synced)"}</span>
                        <span>{v.verifyMethod} {v.verified ? "✓" : ""}</span>
                      </div>
                      <p className="text-emerald-700 mt-1 tabular-nums">
                        Checklist {v.checklistDone} • Order {formatINR(v.orderAmount)} {v.note ? `• ${v.note}` : ""}
                      </p>
                    </div>
                  ))}
                  {(selectedOutlet.recentVisits || []).slice(0, 3).map((v) => (
                    <div key={v.id} className="text-sm bg-slate-50 rounded-xl p-4">
                      <div className="flex justify-between gap-3 font-medium text-slate-900 tabular-nums">
                        <span>{v.date} • {v.checkIn}</span>
                        <span className={v.duration && v.duration < 5 ? "text-red-600 font-bold" : ""}>
                          {v.duration ? `${v.duration} min` : "Missing duration"}
                        </span>
                      </div>
                      <p className="text-slate-500 mt-1">{v.purpose} {v.remarks ? `— ${v.remarks}` : ""}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 space-y-6">
            <div className={`rounded-2xl p-6 border shadow-sm ${needsSameWallVerify ? "bg-amber-50 border-amber-200" : "bg-white border-slate-200"}`}>
              <p className="text-lg font-bold tracking-tight">
                {needsSameWallVerify
                  ? `Same-Wall Verification Required (${selectedOutlet.nearbyCount} nearby)`
                  : "Verify Storefront Check-In"}
              </p>
              <p className="text-sm text-slate-600 mt-1">
                {needsSameWallVerify
                  ? `GPS overlaps with ${(selectedOutlet.nearbyCodes || []).slice(0, 3).join(", ")}. Tap to lock proof.`
                  : "One-tap proof builds trust with zero extra typing."}
              </p>
              <div className="grid grid-cols-3 gap-3 mt-5">
                {[
                  { id: "QR", label: "Counter QR", icon: QrCode },
                  { id: "Photo", label: "Shop Photo", icon: Camera },
                  { id: "Owner OK", label: "Owner OTP", icon: UserCheck },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = verifyMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => { setVerifyMethod(opt.id); setVerified(true); }}
                      className={`${focusRing} flex flex-col items-center gap-2 py-5 px-3 rounded-xl border text-sm font-semibold transition duration-200 ${
                        active && verified
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                          : "bg-white text-slate-700 border-slate-200 hover:border-violet-300 hover:text-violet-700 hover:shadow-sm"
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      <span>{active && verified ? "Verified ✓" : opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={`${card} p-6`}>
              <div className="flex items-center justify-between mb-5">
                <div>
                  <p className="text-lg font-bold tracking-tight">5-Point Counter Checklist</p>
                  <p className="text-sm text-slate-500 mt-0.5">Dynamic for {selectedOutlet.type} • {selectedOutlet.segment}</p>
                </div>
                <span className="text-sm font-semibold tabular-nums text-violet-700 bg-violet-50 px-3 py-1 rounded-full">
                  {Object.values(checkedItems).filter(Boolean).length}/5
                </span>
              </div>
              <div className="space-y-2.5">
                {checklist.map((item) => {
                  const done = !!checkedItems[item.id];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCheckedItems((p) => ({ ...p, [item.id]: !p[item.id] }))}
                      className={`${focusRing} w-full flex items-center gap-3.5 px-4 py-3.5 rounded-xl border text-left transition duration-200 ${
                        done
                          ? "bg-emerald-50 border-emerald-200 text-slate-900"
                          : "bg-white border-slate-200 text-slate-700 hover:border-violet-300 hover:bg-violet-50/40"
                      }`}
                    >
                      {done ? <CheckSquare className="w-5 h-5 text-emerald-600 shrink-0" /> : <Square className="w-5 h-5 text-slate-400 shrink-0" />}
                      <span className="text-sm font-medium">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={`${card} p-6 space-y-4`}>
              <p className="text-lg font-bold tracking-tight">Quick Outcome</p>
              <div className="flex items-center gap-3">
                <div className="relative flex-1">
                  <IndianRupee className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    placeholder="Next order value (₹)"
                    value={orderAmount}
                    onChange={(e) => setOrderAmount(e.target.value)}
                    className={`${field} pl-10 pr-4 py-3 tabular-nums`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setPaymentCollected((p) => !p)}
                  className={`${focusRing} px-5 py-3 rounded-full text-sm font-semibold border whitespace-nowrap transition duration-200 ${
                    paymentCollected
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-white text-slate-700 border-slate-200 hover:border-violet-300 hover:text-violet-700"
                  }`}
                >
                  {paymentCollected ? "Paid ✓" : "Payment?"}
                </button>
              </div>
              <input
                type="text"
                placeholder="1-line note (e.g. Owner needs iPhone 16 Pro stock)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className={`${field} px-4 py-3`}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const tabClass = (active) =>
    `${focusRing} flex items-center gap-2 px-5 py-2 rounded-full text-sm font-semibold transition duration-200 ${
      active ? "bg-violet-700 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
    }`;

  return (
    <div className="min-h-screen bg-[#F8F7FC] text-slate-900 pb-16">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className={`${container} h-16 flex items-center justify-between gap-6`}>
          <div className="flex items-center gap-8 min-w-0">
            <p className="text-sm text-slate-900 font-bold uppercase tracking-wider flex items-center gap-2.5 whitespace-nowrap">
              <span className="h-9 w-9 grid place-items-center rounded-xl bg-violet-700 text-white">
                <Sparkles className="w-4 h-4" />
              </span>
              Intersect Field Pulse
            </p>

            <div className="flex bg-slate-100 p-1 rounded-full border border-slate-200">
              <button onClick={() => setViewMode("BDM")} className={tabClass(viewMode === "BDM")}>
                <Smartphone className="w-4 h-4" /> BDM
              </button>
              <button onClick={() => setViewMode("MANAGER")} className={tabClass(viewMode === "MANAGER")}>
                <LayoutDashboard className="w-4 h-4" /> Manager
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {viewMode === "BDM" && pendingSyncCount > 0 && (
              <button onClick={syncQueueNow} className={`${primaryCta} px-4 py-2 text-sm`}>
                <RefreshCw className="w-4 h-4" /> Sync {pendingSyncCount} Pending
              </button>
            )}

            <button
              onClick={() => setOfflineMode((o) => !o)}
              className={`${focusRing} flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-full border transition duration-200 ${
                offlineMode
                  ? "bg-amber-50 text-amber-700 border-amber-300"
                  : "bg-white text-slate-700 border-slate-200 hover:border-violet-300"
              }`}
              title="Simulate rural low-network mode"
            >
              <WifiOff className="w-4 h-4" />
              {offlineMode ? "Offline Sim" : "Online"}
            </button>

            {viewMode === "BDM" && (
              <div className="flex items-center gap-2 bg-white border border-slate-200 pl-4 pr-3 py-2 rounded-full transition hover:border-violet-300 focus-within:border-violet-600 focus-within:ring-4 focus-within:ring-violet-600/10">
                <MapPin className="w-4 h-4 text-violet-700" />
                <select
                  value={selectedBdmCode}
                  onChange={(e) => { setSelectedBdmCode(e.target.value); setSegmentFilter("All"); }}
                  className="bg-transparent text-sm font-semibold text-slate-900 focus:outline-none cursor-pointer"
                >
                  {appData.bdms.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name} ({b.territory})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className={`${container} pt-10`}>
        <h1 className="text-4xl font-extrabold tracking-tight text-slate-900">
          {viewMode === "BDM" ? "BDM Smart Beat" : "Manager Exception Radar"}
        </h1>

        {viewMode === "BDM" ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 mt-8">
            <div className={`${card} p-6`}>
              <p className={eyebrow}>Outlets</p>
              <p className="text-4xl font-extrabold tracking-tight tabular-nums mt-3">{bdmStats.total}</p>
            </div>
            <div className={`${card} p-6`}>
              <p className={`${eyebrow} flex items-center gap-2`}><span className="h-2 w-2 rounded-full bg-red-500" />At Risk</p>
              <p className="text-4xl font-extrabold tracking-tight tabular-nums mt-3 text-red-600">{bdmStats.atRisk}</p>
            </div>
            <div className={`${card} p-6`}>
              <p className={`${eyebrow} flex items-center gap-2`}><span className="h-2 w-2 rounded-full bg-amber-500" />Same-Wall</p>
              <p className="text-4xl font-extrabold tracking-tight tabular-nums mt-3 text-amber-600">{bdmStats.sameWall}</p>
            </div>
            <div className={`${card} p-6`}>
              <p className={`${eyebrow} flex items-center gap-2`}><span className="h-2 w-2 rounded-full bg-emerald-500" />Logged</p>
              <p className="text-4xl font-extrabold tracking-tight tabular-nums mt-3 text-emerald-600">{bdmStats.loggedToday}</p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-8">
            <div className={`${card} p-6`}>
              <p className={`${eyebrow} flex items-center gap-2`}><span className="h-2 w-2 rounded-full bg-red-500" />Revenue at Risk</p>
              <p className="text-4xl font-extrabold tracking-tight tabular-nums mt-3 text-red-600">{formatINR(managerStats.totalRevAtRisk)}</p>
            </div>
            <div className={`${card} p-6`}>
              <p className={`${eyebrow} flex items-center gap-2`}><span className="h-2 w-2 rounded-full bg-amber-500" />Same-Wall Outlets</p>
              <p className="text-4xl font-extrabold tracking-tight tabular-nums mt-3 text-amber-600">{managerStats.totalSameWall}</p>
            </div>
            <div className={`${card} p-6`}>
              <p className={eyebrow}>Low-Trust Flags</p>
              <p className="text-4xl font-extrabold tracking-tight tabular-nums mt-3">{managerStats.totalLowTrust}</p>
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-8 right-8 z-30">
          <div className="bg-slate-900 text-white text-sm font-semibold px-5 py-3.5 rounded-full shadow-lg flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5" /> {toast}
          </div>
        </div>
      )}

      {viewMode === "MANAGER" ? (
        <div className={`${container} mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start`}>
          <div className={`${card} lg:col-span-7 p-8`}>
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-bold text-xl tracking-tight flex items-center gap-2.5">
                <Flame className="w-5 h-5 text-red-500" /> Revenue-at-Risk by Territory
              </h2>
              <span className="text-sm text-slate-500">12 TN Markets</span>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <th className="py-3 pr-4 font-semibold">Territory</th>
                  <th className="py-3 px-4 font-semibold text-right">Outlets</th>
                  <th className="py-3 px-4 font-semibold text-right">At Risk</th>
                  <th className="py-3 px-4 font-semibold text-right">Same-Wall</th>
                  <th className="py-3 pl-4 font-semibold text-right">Rev. at Risk</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {managerStats.territories.map((t) => (
                  <tr key={t.town} className="border-b border-slate-100 last:border-0 transition-colors hover:bg-violet-50/50">
                    <td className="py-4 pr-4 font-semibold">{t.town}</td>
                    <td className="py-4 px-4 text-right text-slate-500">{t.outlets}</td>
                    <td className="py-4 px-4 text-right font-semibold text-red-600">{t.atRisk}</td>
                    <td className="py-4 px-4 text-right text-amber-600">{t.sameWall}</td>
                    <td className="py-4 pl-4 text-right font-bold">{formatINR(t.revAtRisk)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={`${card} lg:col-span-5 p-8`}>
            <h2 className="font-bold text-xl tracking-tight flex items-center gap-2.5 mb-6">
              <Activity className="w-5 h-5 text-violet-700" /> Top Visit Trust Exceptions
            </h2>
            <div className="space-y-3">
              {managerStats.anomalies.map((o) => (
                <button
                  key={o.code}
                  onClick={() => openOutlet(o)}
                  className={`${focusRing} w-full text-left p-4 rounded-xl border border-slate-200 bg-white transition duration-200 hover:border-violet-300 hover:bg-violet-50/40 hover:shadow-sm flex items-start justify-between gap-4`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{o.name} <span className="text-sm font-normal text-slate-500">({o.town})</span></p>
                    <p className="text-sm text-red-600 mt-1">{o.trust.flags.join(" • ")}</p>
                  </div>
                  <span className={`${pill} tabular-nums shrink-0 ${trustBadge[o.trust.level]}`}>
                    Trust {o.trust.score}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className={`${container} mt-8 space-y-6`}>
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="flex bg-white p-1 rounded-full border border-slate-200 shadow-sm">
              <button onClick={() => setBeatTab("PRIORITY")} className={tabClass(beatTab === "PRIORITY")}>
                <Flame className="w-4 h-4" /> Priority Beat
              </button>
              <button onClick={() => setBeatTab("ROUTE")} className={`${tabClass(beatTab === "ROUTE")} tabular-nums`}>
                <Route className="w-4 h-4" /> Smart Route ({formatDist(totalRouteMeters)})
              </button>
            </div>

            {beatTab === "PRIORITY" && (
              <div className="flex flex-wrap items-center gap-4 min-w-0">
                <div className="flex gap-2">
                  {["All", "At Risk", "VIP", "Active", "Quiet"].map((seg) => (
                    <button
                      key={seg}
                      onClick={() => setSegmentFilter(seg)}
                      className={`${focusRing} px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap border transition duration-200 ${
                        segmentFilter === seg
                          ? "bg-violet-50 text-violet-700 border-violet-300"
                          : "bg-white text-slate-600 border-slate-200 hover:text-slate-900 hover:border-violet-300"
                      }`}
                    >
                      {seg}
                    </button>
                  ))}
                </div>
                <div className="relative w-80">
                  <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search outlet name, code or owner..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className={`${field} rounded-full pl-10 pr-4 py-2.5`}
                  />
                </div>
              </div>
            )}
          </div>

          {beatTab === "ROUTE" ? (
            <div className="space-y-6">
              <div className="bg-violet-50 border border-violet-200 rounded-2xl px-6 py-4 text-sm text-slate-900 flex items-center justify-between">
                <span className="font-semibold flex items-center gap-2.5">
                  <Navigation className="w-5 h-5 text-violet-700" />
                  Auto-sequenced top 12 priority stops by nearest GPS
                </span>
                <span className="font-bold tabular-nums text-violet-700">{formatDist(totalRouteMeters)} total</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-5">
                {smartRoute.map((o, idx) => (
                  <button
                    key={o.code}
                    onClick={() => openOutlet(o)}
                    className={`${cardButton} w-full p-5 flex items-center gap-4`}
                  >
                    <div className="w-11 h-11 rounded-full bg-violet-50 text-violet-700 font-bold text-base tabular-nums flex items-center justify-center shrink-0">
                      {idx + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h2 className="font-semibold text-base tracking-tight truncate">{o.name}</h2>
                        {o.nearbyCount > 0 && (
                          <span className={`${pill} bg-amber-50 text-amber-700 border-amber-200`}>
                            Same-Wall
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-500 mt-1 tabular-nums truncate">
                        {idx === 0 ? "Start here (Highest Priority)" : `${formatDist(o.legDist)} from Stop ${idx}`} • {o.type}
                      </p>
                    </div>
                    <span className={`${pill} shrink-0 ${segmentStyle[o.segment]}`}>
                      {o.segment}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-5">
              {filteredOutlets.map((o) => (
                <button
                  key={o.code}
                  onClick={() => openOutlet(o)}
                  className={`${cardButton} w-full p-6`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="font-semibold text-base tracking-tight truncate">{o.name}</h2>
                        {o.nearbyCount > 0 && (
                          <span className={`${pill} bg-amber-50 text-amber-700 border-amber-200`}>
                            <AlertTriangle className="w-3 h-3" /> Same-Wall
                          </span>
                        )}
                        <span className={`${pill} tabular-nums ${trustBadge[o.trust.level]}`}>
                          Trust {o.trust.score}
                        </span>
                      </div>
                      <p className="text-sm text-slate-500 mt-1.5 truncate">
                        {o.code} • {o.type} • {o.owner}
                      </p>
                    </div>
                    <span className={`${pill} shrink-0 ${segmentStyle[o.segment]}`}>
                      {o.segment}
                    </span>
                  </div>

                  <div className="flex items-center justify-between mt-5 pt-4 border-t border-slate-100 text-sm tabular-nums">
                    <div className="flex items-center gap-4">
                      <span className="font-semibold">
                        {appData.lastMonth.slice(5)}: {formatINR(o.lastVal)}
                      </span>
                      <span className={`font-semibold flex items-center gap-1 ${o.momPct >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                        {o.momPct >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                        {o.momPct}%
                      </span>
                    </div>
                    <span className="text-slate-500 flex items-center gap-1.5">
                      <Store className="w-3.5 h-3.5" /> {o.visitCount} visits
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}