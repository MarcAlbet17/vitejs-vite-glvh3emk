import React, { useState, useEffect } from "react";

const ACCENT_PINK = "#FF4FA3";
const ACCENT_CYAN = "#1BE4FF";
const ACCENT_MAGENTA = "#FF3AF2";

/* === Utilidades === */

function formatDateShort(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "—";
  return d.toISOString().slice(0, 10);
}

function oddsString(prob) {
  if (!prob || prob <= 0) return "—";
  const n = Math.round(1 / prob);
  return `~1 in ${n.toLocaleString()}`;
}

function percentString(prob, digits = 6) {
  if (!prob || prob <= 0) return "0.000000%";
  return `${(prob * 100).toFixed(digits)}%`;
}

function findAirlineFromCode(code, airlines) {
  if (!code || !airlines || !airlines.length) return null;
  const clean = code.replace(/\s+/g, "").toUpperCase();
  const iata = clean.slice(0, 2);
  const icao = clean.slice(0, 3);
  return (
    airlines.find((a) => a.iata === iata) ||
    airlines.find((a) => a.icao === icao) ||
    null
  );
}

function findAircraftForAirline(airline, aircraftDb) {
  if (!airline || !aircraftDb || !aircraftDb.length) return null;
  const code = airline.defaultAircraft || "A320";
  return aircraftDb.find((a) => a.code === code) || null;
}

/* === Barra de vuelos desde el último fatal === */

function ProgressFlights({
  current,
  expected,
  lastResetUtc,
  estimatedEndUtc,
}) {
  const pct = (current / expected) * 100;

  return (
    <section className="progress-section">
      <div className="progress-counter">
        <div className="progress-counter-label">
          SIMULATED COMMERCIAL FLIGHTS
        </div>

        <div className="progress-counter-value">
          {current.toLocaleString()}
        </div>

        <div className="progress-counter-sub">
          SINCE LAST FATAL ACCIDENT
        </div>
      </div>

      <div className="progress-wrapper">
        <div className="progress-scan" />
        <div className="progress-fill" style={{ width: `${pct}%` }} />
        {[0, 25, 50, 75, 100].map((t) => (
          <div
            key={t}
            className="progress-tick"
            style={{ left: `${t}%` }}
          />
        ))}
      </div>

      <div className="progress-dates">
        <span>{formatDateShort(lastResetUtc)}</span>
        <span>{formatDateShort(estimatedEndUtc)}</span>
      </div>
    </section>
  );
}

/* === Tarjeta de riesgo === */

function RiskCard({ title, value, subtitle, note, color }) {
  return (
    <div className="risk-card">
      <div className="risk-card-title">{title}</div>
      <div
        className="risk-card-value"
        style={{ color: color || ACCENT_PINK }}
      >
        {value}
      </div>
      {subtitle && <div className="risk-card-sub">{subtitle}</div>}
      {note && <div className="risk-card-note">{note}</div>}
    </div>
  );
}

/* === Calculadora principal === */

function FlightRiskCalculator({
  metrics,
  airlines,
  aircraftDb,
  lastFatalDateUtc,
  estimatedEndUtc,
  now,
}) {
  const [flight, setFlight] = useState("");
  const [result, setResult] = useState(null);

  const onSubmit = (e) => {
    e.preventDefault();

    const baseRate = metrics.fatalRatePerMillionFlights ?? 0.17;
    const pGlobal = baseRate / 1_000_000;

    const airline = findAirlineFromCode(flight, airlines);
    const aircraft = findAircraftForAirline(airline, aircraftDb);

    // === Fecha simulada (0–4 meses desde hoy) ===
    const maxDaysAhead = 120;
    const randomOffset =
      Math.floor(Math.random() * maxDaysAhead) * 24 * 60 * 60 * 1000;
    const flightDate = new Date(now.getTime() + randomOffset);

    // === Cálculo ciclo Flightality ===
    let cycle = {
      ratio: null,
      bandKey: "NO_DATA",
      bandLabel: "NO CYCLE DATA",
      bandCopy: "No interval information available.",
      pLow: pGlobal,
      pHigh: pGlobal,
      flightDateText: formatDateShort(flightDate.toISOString()),
    };

    try {
      const last = new Date(lastFatalDateUtc);
      const est = new Date(estimatedEndUtc);

      if (!isNaN(last.getTime()) && !isNaN(est.getTime())) {
        const total = est.getTime() - last.getTime();
        const delta = flightDate.getTime() - last.getTime();

        if (total > 0) {
          const r = delta / total;
          cycle.ratio = r;

          if (r < 0) {
            cycle.bandKey = "BEFORE";
            cycle.bandLabel = "BEFORE INTERVAL";
            cycle.bandCopy =
              "Flight occurs before the current Flightality safety cycle even begins.";
          } else if (r < 0.33) {
            cycle.bandKey = "STABLE";
            cycle.bandLabel = "STABLE ALTITUDE";
            cycle.bandCopy =
              "Low theoretical cycle tension. Safely inside the calm side of the curve.";
          } else if (r < 0.66) {
            cycle.bandKey = "TURBULENCE";
            cycle.bandLabel = "TURBULENCE ZONE";
            cycle.bandCopy =
              "Approaching the mid-cycle zone where theoretical tension starts to rise.";
          } else if (r <= 1) {
            cycle.bandKey = "CRITICAL";
            cycle.bandLabel = "CRITICAL BAND";
            cycle.bandCopy =
              "Inside the speculative peak accident window of the Flightality cycle.";
          } else {
            cycle.bandKey = "OVERDUE";
            cycle.bandLabel = "OVERDUE SECTOR";
            cycle.bandCopy =
              "Beyond the expected threshold. The cycle is living on borrowed time.";
          }

          const clamped = Math.max(0, Math.min(r, 2));
          const factor = 1 + clamped * 4; // hasta 9×
          cycle.pLow = pGlobal;
          cycle.pHigh = pGlobal * factor;
        }
      }
    } catch (err) {
      console.error(err);
    }

    setResult({
      global: { p: pGlobal },
      airline: airline || null,
      aircraft: aircraft || null,
      cycle,
    });
  };

  /* === Tarjetas === */

  const globalCard = (() => {
    if (!result?.global) return null;
    const p = result.global.p;
    return {
      title: "GLOBAL BASELINE (IATA)",
      value: percentString(p, 6),
      subtitle: oddsString(p),
      note: "Approximate fatal-accident rate based on recent global data.",
      color: ACCENT_PINK,
    };
  })();

  const airlineCard = (() => {
    const a = result?.airline;
    if (!a) {
      return {
        title: "AIRLINE HISTORY",
        value: "NO DATA",
        subtitle: "",
        note: "No airline match found in demo dataset.",
        color: ACCENT_CYAN,
      };
    }

    const accidents =
      a.fatalAccidents === 0
        ? "0 known fatal accidents"
        : `${a.fatalAccidents} known fatal accidents`;

    let subtitle = accidents;
    if (a.lastFatalYear) subtitle += ` • last in ${a.lastFatalYear}`;

    return {
      title: `AIRLINE • ${a.name}`,
      value: a.fatalAccidents.toString(),
      subtitle,
      note: a.note || "Historical records only.",
      color: ACCENT_CYAN,
    };
  })();

  const aircraftCard = (() => {
    const ac = result?.aircraft;
    if (!ac) {
      return {
        title: "AIRCRAFT TYPE",
        value: "UNKNOWN",
        subtitle: "No model data for this airline in demo.",
        note: "",
        color: ACCENT_MAGENTA,
      };
    }

    return {
      title: `AIRCRAFT • ${ac.name}`,
      value: ac.fatalAccidents.toString(),
      subtitle: `${ac.fatalAccidents} fatal accidents • ≈${ac.approxFlightsMillions}M flights since ${ac.sinceYear}`,
      note: ac.note || "",
      color: ACCENT_MAGENTA,
    };
  })();

  const cycle = result?.cycle;

  const flightDateCard = (() => {
    if (!cycle) {
      return {
        title: "DEPARTURE DATE (SIMULATED)",
        value: "—",
        subtitle: "",
        note: "",
        color: ACCENT_CYAN,
      };
    }
    const r = cycle.ratio;
    const pct =
      r < 0 ? "<0%" : r > 1 ? ">100%" : `~${Math.round(r * 100)}%`;

    return {
      title: "DEPARTURE DATE (SIMULATED)",
      value: cycle.flightDateText,
      subtitle: `${pct} of interval • ${cycle.bandLabel}`,
      note: "Randomized within a 0–4 month window.",
      color: ACCENT_CYAN,
    };
  })();

  const cycleTensionCard = (() => ({
    title: "FLIGHTALITY CYCLE TENSION™",
    value: cycle?.bandLabel ?? "UNKNOWN",
    subtitle: cycle?.bandCopy ?? "",
    note: "Narrative tension level inside the speculative accident cycle.",
    color:
      cycle?.bandKey === "CRITICAL" || cycle?.bandKey === "OVERDUE"
        ? "#FF3A5F"
        : ACCENT_PINK,
  }))();

  const cycleProbCard = (() => {
    if (!cycle) {
      return {
        title: "CYCLE WINDOW PROBABILITY",
        value: "0.000000%",
        subtitle: "",
        note: "",
        color: ACCENT_MAGENTA,
      };
    }

    const high = cycle.pHigh;

    return {
      title: "CYCLE WINDOW PROBABILITY",
      value: percentString(high, 6),
      subtitle: oddsString(high),
      note: "Cycle-adjusted speculative probability (not real-world risk).",
      color: ACCENT_MAGENTA,
    };
  })();

  return (
    <section className="console">
      <div className="term-panel">
        <div className="term-head">
          <span className="term-dots">
            <span
              className="term-dot"
              style={{ background: "#ff5f57" }}
            />
            <span
              className="term-dot"
              style={{ background: "#febc2e" }}
            />
            <span
              className="term-dot"
              style={{ background: "#28c840" }}
            />
          </span>
          <span>RISK CONSOLE / リスク端末</span>
        </div>

        <div className="term-body">
          <form className="prob-form" onSubmit={onSubmit}>
            <div className="prob-field">
              <label className="prob-label">FLIGHT NUMBER</label>
              <input
                className="prob-input"
                placeholder="e.g., IB3171"
                value={flight}
                onChange={(e) => setFlight(e.target.value.toUpperCase())}
              />
            </div>

            <button className="prob-button" type="submit">
              Analyze
            </button>
          </form>

          {result && (
            <div className="risk-grid">
              <RiskCard {...globalCard} />
              <RiskCard {...airlineCard} />
              <RiskCard {...aircraftCard} />

              <RiskCard {...flightDateCard} />
              <RiskCard {...cycleTensionCard} />
              <RiskCard {...cycleProbCard} />
            </div>
          )}

          <div className="prob-disclaimer">
            Disclaimer: All values are illustrative, based on simplified
            historical data. They do not represent real-time safety
            assessments.
          </div>
        </div>
      </div>
    </section>
  );
}

/* === App principal === */

export default function App() {
  const year = new Date().getFullYear();

  const [metrics, setMetrics] = useState(null);
  const [airlines, setAirlines] = useState([]);
  const [aircraftDb, setAircraftDb] = useState([]);
  const [error, setError] = useState(null);
  const [now, setNow] = useState(new Date());

  const fallbackMetrics = {
    lastFatalDateUtc: "2025-11-04T14:06:00Z",
    expectedIntervalFlights: 5_800_000,
    averageFlightsPerDayCommercial: 111_000,
    fatalRatePerMillionFlights: 0.17,
    medianWaitDays: 36,
    p95WaitDays: 156,
    source: "Demo data",
  };

  useEffect(() => {
    fetch("/metrics.json")
      .then((res) => res.json())
      .then((data) => setMetrics(data))
      .catch(() => setMetrics(fallbackMetrics));
  }, []);

  useEffect(() => {
    fetch("/airlines.json")
      .then((res) => res.json())
      .then((data) => setAirlines(data));
  }, []);

  useEffect(() => {
    fetch("/aircraft.json")
      .then((res) => res.json())
      .then((data) => setAircraftDb(data));
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const data = metrics || fallbackMetrics;

  const lastFatalDate = new Date(data.lastFatalDateUtc);
  const msSinceFatal = now.getTime() - lastFatalDate.getTime();
  const avgPerDay = data.averageFlightsPerDayCommercial;
  const avgPerSec = avgPerDay / 86400;

  const flightsSinceLastFatal = Math.round(
    (msSinceFatal / 1000) * avgPerSec
  );

  const expected = data.expectedIntervalFlights;
  const secondsToExpected = expected / avgPerSec;
  const estimatedEndUtc = new Date(
    lastFatalDate.getTime() + secondsToExpected * 1000
  ).toISOString();

  return (
    <div className="page">
      <div className="page-inner">
        {/* HERO POSTER */}
        <section className="hero">
          <div className="hero-left">
            <div className="hero-brand-card">
              <div className="hero-brand-row">
                <div className="brand-square" />
                <div className="hero-title-block">
                  <div className="hero-title-main">FLIGHTALITY</div>
                  <div className="hero-title-sub">
                    FLIGHT CYCLE INDEX • フライトタリティ 事故サイクル
                  </div>
                </div>
              </div>
              <p className="hero-tagline-en">
                Counting the skies until fate strikes again.
              </p>
              <p className="hero-tagline-jp">
                想像上の事故確率モニター v0.1 — 実際の安全指標ではありません。
              </p>
            </div>
            <div className="hero-meta-strip">
              <span>SPECULATIVE ACCIDENT-CYCLE MONITOR / NOT FOR OPERATIONAL USE.</span>
            </div>
          </div>

          <div className="hero-right">
            <div className="hero-right-top">
              <div className="live-pill">SIMULATED • UTC</div>
            </div>
            <div className="hero-orbit-card">
              <svg
                className="hero-orbit-svg"
                viewBox="0 0 220 120"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient
                    id="orbitGrad"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="0%"
                  >
                    <stop offset="0%" stopColor="#345162" />
                    <stop offset="100%" stopColor="#6fa9c7" />
                  </linearGradient>
                </defs>

                {/* fondo cuadriculado */}
                <g
                  stroke="#283546"
                  strokeWidth="0.5"
                  opacity="0.7"
                >
                  {Array.from({ length: 10 }).map((_, i) => (
                    <line
                      key={`v${i}`}
                      x1={10 + i * 20}
                      y1="10"
                      x2={10 + i * 20}
                      y2="110"
                    />
                  ))}
                  {Array.from({ length: 5 }).map((_, i) => (
                    <line
                      key={`h${i}`}
                      x1="10"
                      y1={20 + i * 18}
                      x2="210"
                      y2={20 + i * 18}
                    />
                  ))}
                </g>

                {/* planeta */}
                <circle
                  cx="120"
                  cy="60"
                  r="26"
                  fill="#101821"
                  stroke="#6fa9c7"
                  strokeWidth="2"
                />

                {/* órbita */}
                <ellipse
                  cx="120"
                  cy="60"
                  rx="70"
                  ry="30"
                  fill="none"
                  stroke="url(#orbitGrad)"
                  strokeWidth="2"
                />

                {/* avión */}
                <g transform="translate(60,50) rotate(-12)">
                  <rect
                    x="-6"
                    y="-2"
                    width="16"
                    height="4"
                    fill="#f2e8d5"
                  />
                  <polygon
                    points="10,0 18,-4 18,4"
                    fill="#f2e8d5"
                  />
                </g>
              </svg>

              <div className="hero-orbit-caption">
                <div className="hero-orbit-caption-main">
                  GLOBAL CYCLE MAP
                </div>
                <div className="hero-orbit-caption-sub">
                  世界商業飛行 ・ 事故サイクル・マップ
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FLIGHT STRIP (contador + barra) */}
        <section className="flight-strip">
          <ProgressFlights
            current={flightsSinceLastFatal}
            expected={expected}
            lastResetUtc={data.lastFatalDateUtc}
            estimatedEndUtc={estimatedEndUtc}
          />
        </section>

        {/* CONSOLE */}
        <FlightRiskCalculator
          metrics={data}
          airlines={airlines}
          aircraftDb={aircraftDb}
          lastFatalDateUtc={data.lastFatalDateUtc}
          estimatedEndUtc={estimatedEndUtc}
          now={now}
        />

        <footer className="footer">
          <div>© {year} Flightality. All rights reserved.</div>
          <div className="footer-links">
            <a href="#">Transparency</a>
            <a href="#">Sources</a>
            <a href="#">Disclaimer</a>
          </div>
        </footer>
      </div>
    </div>
  );
}








