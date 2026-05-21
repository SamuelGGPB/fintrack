import { useState, useEffect, useMemo } from "react";

const EXCHANGE_RATE = 3.75;

const CATEGORIES = [
  { id: "comida", label: "Comida fuera", emoji: "🍔", color: "#FF6B6B" },
  { id: "supermercado", label: "Supermercado", emoji: "🛒", color: "#4ECDC4" },
  { id: "transporte", label: "Transporte", emoji: "🚗", color: "#45B7D1" },
  { id: "hormiga", label: "Gastos hormiga", emoji: "☕", color: "#F7DC6F" },
  { id: "entretenimiento", label: "Entretenimiento", emoji: "🎬", color: "#BB8FCE" },
  { id: "salud", label: "Salud", emoji: "🏥", color: "#82E0AA" },
  { id: "hogar", label: "Hogar", emoji: "🏠", color: "#F0B27A" },
  { id: "otros", label: "Otros", emoji: "📦", color: "#AEB6BF" },
];

const getCategoryKeywords = () => ({
  comida: ["restaurante","comida","almuerzo","cena","desayuno","pizza","burger","pollo","sushi","menú","lunch","dinner","breakfast","mcdonalds","kfc","bembos","norky","chifa","ceviche","lomo","taco","sandwich","sándwich","café con","lonche"],
  supermercado: ["wong","metro","plaza vea","tottus","vivanda","supermercado","mercado","bodega","verduras","frutas","carne","leche","pan","arroz","abarrotes","grocery"],
  transporte: ["taxi","uber","cabify","beat","indriver","bus","micro","combi","metro","tren","combustible","gasolina","peaje","estacionamiento","parking","moto","delivery","rappi","pedidos ya"],
  hormiga: ["café","coffee","starbucks","agua","gaseosa","snack","chicle","helado","cigarro","periódico","revista","propina","golosina","dulce","jugo"],
  entretenimiento: ["cine","netflix","spotify","juego","concierto","teatro","museo","parque","gym","gimnasio","deporte","fiesta","bar","discoteca","club","steam","amazon prime","youtube","disney"],
  salud: ["farmacia","botica","inkafarma","mifarma","médico","doctor","clínica","hospital","dentista","lente","óptica","vitamina","medicina","pastilla","consulta"],
  hogar: ["luz","agua","internet","teléfono","alquiler","renta","limpieza","ferretería","mueble","electrodoméstico","ropa","zapato","calzado","lavandería"],
});

function classifyExpense(description) {
  const lower = description.toLowerCase();
  const keywords = getCategoryKeywords();
  for (const [cat, words] of Object.entries(keywords)) {
    if (words.some(w => lower.includes(w))) return cat;
  }
  return "otros";
}

function getCurrentPeriod() {
  const now = new Date();
  const day = now.getDate();
  let start, end;
  if (day >= 24) {
    start = new Date(now.getFullYear(), now.getMonth(), 24);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 23);
  } else {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 24);
    end = new Date(now.getFullYear(), now.getMonth(), 23);
  }
  return { start, end };
}

function getPeriodLabel(start, end) {
  const months = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];
  return `24 ${months[start.getMonth()]} – 23 ${months[end.getMonth()]} ${end.getFullYear()}`;
}

function daysRemaining(end) {
  const now = new Date();
  const diff = end - now;
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

function formatSoles(amount) {
  return `S/ ${Number(amount).toFixed(2)}`;
}

const STORAGE_KEY = "fintrack_data_v2";

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { expenses: [], budgets: {}, settings: { income: "", savingGoal: "", periodDay: 24 } };
}

function saveData(data) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
}

// ── AI call ──────────────────────────────────────────────────────────────────
async function callClaude(prompt) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const data = await res.json();
  return data.content?.map(b => b.text || "").join("") || "";
}

// ── Main App ─────────────────────────────────────────────────────────────────
export default function FinTrack() {
  const [tab, setTab] = useState("home");
  const [data, setData] = useState(loadData);
  const todayStr = () => new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({ amount: "", currency: "PEN", description: "", category: "", date: todayStr() });
  const [aiLoading, setAiLoading] = useState(false);
  const [aiText, setAiText] = useState("");
  const [budgetMode, setBudgetMode] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState({});
  const [view, setView] = useState("nominal");
  const [editId, setEditId] = useState(null);
  const [toast, setToast] = useState("");
  const [goalInput, setGoalInput] = useState("");
  const [incomeInput, setIncomeInput] = useState(data.settings.income || "");
  const [periodOffset, setPeriodOffset] = useState(0);

  const currentPeriod = useMemo(() => {
    const base = getCurrentPeriod();
    const offsetMs = periodOffset * 30 * 24 * 60 * 60 * 1000;
    return {
      start: new Date(base.start.getTime() + offsetMs),
      end: new Date(base.end.getTime() + offsetMs),
    };
  }, [periodOffset]);

  useEffect(() => { saveData(data); }, [data]);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  }

  const periodExpenses = useMemo(() =>
    data.expenses.filter(e => {
      const d = new Date(e.date);
      return d >= currentPeriod.start && d <= currentPeriod.end;
    }), [data.expenses, currentPeriod]);

  const totalPEN = useMemo(() =>
    periodExpenses.reduce((s, e) => s + (e.currency === "USD" ? e.amount * EXCHANGE_RATE : e.amount), 0),
    [periodExpenses]);

  const byCategory = useMemo(() => {
    const map = {};
    CATEGORIES.forEach(c => { map[c.id] = 0; });
    periodExpenses.forEach(e => {
      const val = e.currency === "USD" ? e.amount * EXCHANGE_RATE : e.amount;
      map[e.category] = (map[e.category] || 0) + val;
    });
    return map;
  }, [periodExpenses]);

  const days = daysRemaining(currentPeriod.end);

  function addExpense() {
    if (!form.amount || !form.description) return showToast("Completa monto y descripción");
    const amt = parseFloat(form.amount);
    if (isNaN(amt) || amt <= 0) return showToast("Monto inválido");
    const cat = form.category || classifyExpense(form.description);
    const expense = {
      id: Date.now(),
      amount: amt,
      currency: form.currency,
      description: form.description,
      category: cat,
      date: new Date(form.date + "T12:00:00").toISOString(),
    };
    if (editId) {
      setData(d => ({ ...d, expenses: d.expenses.map(e => e.id === editId ? { ...expense, id: editId } : e) }));
      setEditId(null);
      showToast("Gasto actualizado ✓");
    } else {
      setData(d => ({ ...d, expenses: [expense, ...d.expenses] }));
      showToast(`Clasificado como "${CATEGORIES.find(c=>c.id===cat)?.label}" ✓`);
    }
    setForm({ amount: "", currency: "PEN", description: "", category: "", date: todayStr() });
  }

  function deleteExpense(id) {
    setData(d => ({ ...d, expenses: d.expenses.filter(e => e.id !== id) }));
    showToast("Gasto eliminado");
  }

  function startEdit(e) {
    setForm({ amount: String(e.amount), currency: e.currency, description: e.description, category: e.category, date: e.date.slice(0,10) });
    setEditId(e.id);
    setTab("home");
  }

  async function getAiAdvice() {
    setAiLoading(true);
    setAiText("");
    const summary = CATEGORIES.map(c =>
      `- ${c.label}: S/ ${(byCategory[c.id]||0).toFixed(2)} (presupuesto: S/ ${data.budgets[c.id]||"no definido"})`
    ).join("\n");
    const prompt = `Eres un asesor de finanzas personales. El usuario lleva sus gastos en soles peruanos. 
Resumen del período actual:
${summary}
Total gastado: S/ ${totalPEN.toFixed(2)}
Ingreso mensual: ${data.settings.income ? "S/ " + data.settings.income : "no indicado"}
Meta de ahorro: ${data.settings.savingGoal ? "S/ " + data.settings.savingGoal : "no indicada"}
Días restantes del período: ${days}

Analiza los gastos y da 3-5 recomendaciones concretas, específicas y accionables para ahorrar más. 
Menciona cifras exactas. Sé directo y práctico. Usa emojis. Escribe en español.`;
    const text = await callClaude(prompt);
    setAiText(text);
    setAiLoading(false);
  }

  async function getAiBudgets() {
    if (!incomeInput) return showToast("Ingresa tu ingreso primero");
    setAiLoading(true);
    const prompt = `Eres asesor financiero. El usuario gana S/ ${incomeInput} por período y quiere ahorrar S/ ${goalInput || "el máximo posible"}.
Historial de gastos recientes por categoría:
${CATEGORIES.map(c=>`- ${c.label}: S/ ${(byCategory[c.id]||0).toFixed(2)}`).join("\n")}

Sugiere un presupuesto realista para cada categoría en soles peruanos. 
Responde SOLO en JSON sin ningún texto adicional ni backticks, con este formato exacto:
{"comida":X,"supermercado":X,"transporte":X,"hormiga":X,"entretenimiento":X,"salud":X,"hogar":X,"otros":X}`;
    try {
      const text = await callClaude(prompt);
      const clean = text.replace(/```json|```/g,"").trim();
      const parsed = JSON.parse(clean);
      setBudgetDraft(prev => ({ ...prev, ...Object.fromEntries(Object.entries(parsed).map(([k,v])=>[k,String(v)])) }));
      showToast("Presupuestos sugeridos por IA ✓");
    } catch { showToast("Error al obtener sugerencias"); }
    setAiLoading(false);
  }

  function saveBudgets() {
    const budgets = {};
    CATEGORIES.forEach(c => { if (budgetDraft[c.id]) budgets[c.id] = parseFloat(budgetDraft[c.id]) || 0; });
    setData(d => ({ ...d, budgets, settings: { ...d.settings, income: incomeInput, savingGoal: goalInput } }));
    setBudgetMode(false);
    showToast("Presupuestos guardados ✓");
  }

  const totalBudget = CATEGORIES.reduce((s,c) => s + (parseFloat(data.budgets[c.id])||0), 0);

  return (
    <div style={styles.root}>
      {/* Toast */}
      {toast && <div style={styles.toast}>{toast}</div>}

      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerTop}>
          <div>
            <div style={styles.appName}>FinTrack</div>
            <div style={styles.periodLabel}>{getPeriodLabel(currentPeriod.start, currentPeriod.end)}</div>
          </div>
          <div style={styles.periodNav}>
            <button style={styles.navBtn} onClick={() => setPeriodOffset(p => p - 1)}>‹</button>
            {periodOffset !== 0 && <button style={styles.navBtn} onClick={() => setPeriodOffset(0)}>Hoy</button>}
            <button style={styles.navBtn} onClick={() => setPeriodOffset(p => p + 1)}>›</button>
          </div>
        </div>
        <div style={styles.headerStats}>
          <div style={styles.stat}>
            <div style={styles.statVal}>{formatSoles(totalPEN)}</div>
            <div style={styles.statLbl}>Gastado</div>
          </div>
          {totalBudget > 0 && (
            <div style={styles.stat}>
              <div style={styles.statVal}>{formatSoles(Math.max(0, totalBudget - totalPEN))}</div>
              <div style={styles.statLbl}>Disponible</div>
            </div>
          )}
          <div style={styles.stat}>
            <div style={styles.statVal}>{days}d</div>
            <div style={styles.statLbl}>Restantes</div>
          </div>
          <div style={styles.stat}>
            <div style={styles.statVal}>{periodExpenses.length}</div>
            <div style={styles.statLbl}>Gastos</div>
          </div>
        </div>
        {totalBudget > 0 && (
          <div style={styles.globalBar}>
            <div style={{
              ...styles.globalBarFill,
              width: `${Math.min(100, (totalPEN/totalBudget)*100)}%`,
              background: totalPEN/totalBudget > 0.9 ? "#FF6B6B" : totalPEN/totalBudget > 0.7 ? "#F7DC6F" : "#82E0AA"
            }} />
          </div>
        )}
      </div>

      {/* Content */}
      <div style={styles.content}>

        {/* HOME TAB */}
        {tab === "home" && (
          <div>
            {/* Add form */}
            <div style={styles.card}>
              <div style={styles.cardTitle}>{editId ? "✏️ Editar gasto" : "➕ Nuevo gasto"}</div>
              <div style={styles.row}>
                <input
                  style={{...styles.input, flex:1}}
                  placeholder="Monto"
                  type="number"
                  inputMode="decimal"
                  value={form.amount}
                  onChange={e => setForm(f => ({...f, amount: e.target.value}))}
                />
                <select style={{...styles.input, width: 80}} value={form.currency} onChange={e => setForm(f=>({...f, currency: e.target.value}))}>
                  <option value="PEN">S/</option>
                  <option value="USD">USD</option>
                </select>
              </div>
              {form.currency === "USD" && form.amount && (
                <div style={styles.convertNote}>≈ {formatSoles(parseFloat(form.amount || 0) * EXCHANGE_RATE)} (TC: {EXCHANGE_RATE})</div>
              )}
              <input
                style={styles.input}
                placeholder="¿En qué gastaste? (ej: almuerzo en el trabajo)"
                value={form.description}
                onChange={e => setForm(f => ({...f, description: e.target.value}))}
                onKeyDown={e => e.key === "Enter" && addExpense()}
              />
              <select style={styles.input} value={form.category} onChange={e => setForm(f=>({...f, category: e.target.value}))}>
                <option value="">Categoría automática</option>
                {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.emoji} {c.label}</option>)}
              </select>
              <div style={styles.inputLabel}>📅 Fecha del gasto</div>
              <input
                style={styles.input}
                type="date"
                value={form.date}
                onChange={e => setForm(f => ({...f, date: e.target.value}))}
              />
              <div style={styles.row}>
                <button style={styles.btn} onClick={addExpense}>{editId ? "Guardar cambios" : "Registrar gasto"}</button>
                {editId && <button style={styles.btnSecondary} onClick={() => { setEditId(null); setForm({amount:"",currency:"PEN",description:"",category:"",date:todayStr()}); }}>Cancelar</button>}
              </div>
            </div>

            {/* Recent expenses */}
            <div style={styles.card}>
              <div style={styles.cardTitle}>📋 Gastos del período</div>
              {periodExpenses.length === 0 ? (
                <div style={styles.empty}>Aún no hay gastos registrados</div>
              ) : (
                periodExpenses.map(e => {
                  const cat = CATEGORIES.find(c => c.id === e.category) || CATEGORIES[7];
                  const valPEN = e.currency === "USD" ? e.amount * EXCHANGE_RATE : e.amount;
                  return (
                    <div key={e.id} style={styles.expenseRow}>
                      <div style={{...styles.catDot, background: cat.color}}>{cat.emoji}</div>
                      <div style={styles.expDesc}>
                        <div style={styles.expName}>{e.description}</div>
                        <div style={styles.expMeta}>{cat.label} · {new Date(e.date).toLocaleDateString("es-PE",{day:"2-digit",month:"short"})}</div>
                      </div>
                      <div style={styles.expRight}>
                        <div style={styles.expAmount}>
                          {e.currency === "USD" ? `$${e.amount.toFixed(2)}` : formatSoles(e.amount)}
                        </div>
                        {e.currency === "USD" && <div style={styles.expAmountSmall}>{formatSoles(valPEN)}</div>}
                        <div style={styles.expActions}>
                          <button style={styles.iconBtn} onClick={() => startEdit(e)}>✏️</button>
                          <button style={styles.iconBtn} onClick={() => deleteExpense(e.id)}>🗑️</button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* RESUMEN TAB */}
        {tab === "resumen" && (
          <div>
            <div style={styles.viewToggle}>
              {["nominal","porcentual","tendencia"].map(v => (
                <button key={v} style={view===v ? styles.toggleActive : styles.toggleBtn} onClick={() => setView(v)}>
                  {v === "nominal" ? "S/ Nominal" : v === "porcentual" ? "% Porcentual" : "📈 Tendencia"}
                </button>
              ))}
            </div>

            {view === "nominal" && (
              <div style={styles.card}>
                <div style={styles.cardTitle}>Gastos por categoría</div>
                {CATEGORIES.map(c => {
                  const spent = byCategory[c.id] || 0;
                  const budget = data.budgets[c.id] || 0;
                  const pct = budget > 0 ? Math.min(100, (spent/budget)*100) : 0;
                  const barColor = pct > 90 ? "#FF6B6B" : pct > 70 ? "#F7DC6F" : "#82E0AA";
                  if (spent === 0 && budget === 0) return null;
                  return (
                    <div key={c.id} style={styles.catRow}>
                      <div style={styles.catRowTop}>
                        <span>{c.emoji} {c.label}</span>
                        <span style={{fontWeight:700, color: c.color}}>{formatSoles(spent)}</span>
                      </div>
                      {budget > 0 && (
                        <>
                          <div style={styles.budgetBar}>
                            <div style={{...styles.budgetBarFill, width:`${pct}%`, background: barColor}} />
                          </div>
                          <div style={styles.budgetMeta}>{formatSoles(spent)} / {formatSoles(budget)} ({pct.toFixed(0)}%)</div>
                        </>
                      )}
                    </div>
                  );
                })}
                {totalPEN === 0 && <div style={styles.empty}>Sin gastos en este período</div>}
              </div>
            )}

            {view === "porcentual" && (
              <div style={styles.card}>
                <div style={styles.cardTitle}>Distribución porcentual</div>
                {totalPEN === 0 ? <div style={styles.empty}>Sin gastos en este período</div> : (
                  <>
                    <PieChart data={byCategory} total={totalPEN} />
                    <div style={{marginTop:16}}>
                      {CATEGORIES.filter(c => (byCategory[c.id]||0) > 0).sort((a,b)=>(byCategory[b.id]||0)-(byCategory[a.id]||0)).map(c => {
                        const pct = ((byCategory[c.id]||0)/totalPEN*100).toFixed(1);
                        return (
                          <div key={c.id} style={styles.pctRow}>
                            <div style={{...styles.pctDot, background: c.color}} />
                            <span style={styles.pctLabel}>{c.emoji} {c.label}</span>
                            <span style={styles.pctValue}>{pct}%</span>
                            <span style={styles.pctAmount}>{formatSoles(byCategory[c.id]||0)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}

            {view === "tendencia" && (
              <TrendView expenses={data.expenses} />
            )}
          </div>
        )}

        {/* PRESUPUESTO TAB */}
        {tab === "presupuesto" && (
          <div>
            <div style={styles.card}>
              <div style={styles.cardTitle}>🎯 Mi objetivo de ahorro</div>
              <div style={styles.row}>
                <div style={{flex:1}}>
                  <div style={styles.inputLabel}>Ingreso del período (S/)</div>
                  <input style={styles.input} type="number" inputMode="decimal" placeholder="Ej: 3000" value={incomeInput} onChange={e => setIncomeInput(e.target.value)} />
                </div>
                <div style={{flex:1}}>
                  <div style={styles.inputLabel}>Meta de ahorro (S/)</div>
                  <input style={styles.input} type="number" inputMode="decimal" placeholder="Ej: 500" value={goalInput} onChange={e => setGoalInput(e.target.value)} />
                </div>
              </div>
              <button style={{...styles.btn, background:"#BB8FCE"}} onClick={getAiBudgets} disabled={aiLoading}>
                {aiLoading ? "Calculando..." : "✨ Sugerir presupuestos con IA"}
              </button>
            </div>

            <div style={styles.card}>
              <div style={styles.cardTitle}>💰 Presupuesto por categoría</div>
              {CATEGORIES.map(c => (
                <div key={c.id} style={styles.budgetInputRow}>
                  <div style={styles.budgetInputLabel}>{c.emoji} {c.label}</div>
                  <div style={styles.row}>
                    <span style={styles.currencyPrefix}>S/</span>
                    <input
                      style={{...styles.input, flex:1, marginBottom:0}}
                      type="number"
                      inputMode="decimal"
                      placeholder="0"
                      value={budgetDraft[c.id] ?? (data.budgets[c.id] ? String(data.budgets[c.id]) : "")}
                      onChange={e => setBudgetDraft(d => ({...d, [c.id]: e.target.value}))}
                    />
                  </div>
                </div>
              ))}
              <div style={styles.budgetTotal}>
                Total presupuestado: {formatSoles(CATEGORIES.reduce((s,c) => s + (parseFloat(budgetDraft[c.id] ?? data.budgets[c.id]) || 0), 0))}
              </div>
              <button style={styles.btn} onClick={saveBudgets}>Guardar presupuestos</button>
            </div>
          </div>
        )}

        {/* IA TAB */}
        {tab === "ia" && (
          <div>
            <div style={styles.card}>
              <div style={styles.cardTitle}>🤖 Análisis inteligente</div>
              <div style={styles.aiSummary}>
                <div>Total gastado este período: <strong>{formatSoles(totalPEN)}</strong></div>
                {data.settings.income && <div>Ingreso: <strong>S/ {data.settings.income}</strong></div>}
                {data.settings.savingGoal && <div>Meta de ahorro: <strong>S/ {data.settings.savingGoal}</strong></div>}
              </div>
              <button style={styles.btn} onClick={getAiAdvice} disabled={aiLoading}>
                {aiLoading ? "Analizando..." : "🔍 Analizar mis gastos"}
              </button>
              {aiLoading && <div style={styles.aiLoading}>La IA está analizando tu situación financiera...</div>}
              {aiText && (
                <div style={styles.aiResult}>
                  {aiText.split("\n").map((line, i) => <div key={i} style={line.startsWith("-") || /^\d\./.test(line) ? styles.aiLine : styles.aiPara}>{line}</div>)}
                </div>
              )}
            </div>

            {days > 0 && totalPEN > 0 && (
              <div style={styles.card}>
                <div style={styles.cardTitle}>📊 Proyección del período</div>
                <Projection expenses={periodExpenses} total={totalPEN} days={days} currentPeriod={currentPeriod} budgets={data.budgets} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom nav */}
      <nav style={styles.nav}>
        {[
          {id:"home", emoji:"🏠", label:"Inicio"},
          {id:"resumen", emoji:"📊", label:"Resumen"},
          {id:"presupuesto", emoji:"💰", label:"Presupuesto"},
          {id:"ia", emoji:"🤖", label:"IA"},
        ].map(t => (
          <button key={t.id} style={tab===t.id ? styles.navItemActive : styles.navItem} onClick={() => setTab(t.id)}>
            <span style={styles.navEmoji}>{t.emoji}</span>
            <span style={styles.navLabel}>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

// ── Pie Chart ────────────────────────────────────────────────────────────────
function PieChart({ data, total }) {
  const size = 200;
  const cx = size / 2, cy = size / 2, r = 75;
  let angle = -Math.PI / 2;
  const slices = CATEGORIES.filter(c => (data[c.id]||0) > 0).map(c => {
    const pct = (data[c.id]||0) / total;
    const start = angle;
    angle += pct * 2 * Math.PI;
    return { ...c, pct, start, end: angle };
  });
  return (
    <svg width={size} height={size} style={{display:"block",margin:"0 auto"}}>
      {slices.map((s, i) => {
        const x1 = cx + r * Math.cos(s.start), y1 = cy + r * Math.sin(s.start);
        const x2 = cx + r * Math.cos(s.end), y2 = cy + r * Math.sin(s.end);
        const large = s.pct > 0.5 ? 1 : 0;
        return <path key={i} d={`M${cx},${cy} L${x1},${y1} A${r},${r} 0 ${large},1 ${x2},${y2} Z`} fill={s.color} stroke="#1a1a2e" strokeWidth={2} />;
      })}
      <circle cx={cx} cy={cy} r={45} fill="#1a1a2e" />
      <text x={cx} y={cy-6} textAnchor="middle" fill="#fff" fontSize={11} fontFamily="monospace">Total</text>
      <text x={cx} y={cy+10} textAnchor="middle" fill="#fff" fontSize={12} fontWeight="bold" fontFamily="monospace">S/{total.toFixed(0)}</text>
    </svg>
  );
}

// ── Trend View ───────────────────────────────────────────────────────────────
function TrendView({ expenses }) {
  const periods = [];
  for (let i = 2; i >= 0; i--) {
    const offset = -i;
    const base = getCurrentPeriod();
    const offsetMs = offset * 30 * 24 * 60 * 60 * 1000;
    const start = new Date(base.start.getTime() + offsetMs);
    const end = new Date(base.end.getTime() + offsetMs);
    const filtered = expenses.filter(e => { const d = new Date(e.date); return d >= start && d <= end; });
    const total = filtered.reduce((s,e) => s + (e.currency==="USD" ? e.amount*EXCHANGE_RATE : e.amount), 0);
    periods.push({ label: getPeriodLabel(start, end).split(" – ")[0], total });
  }
  const max = Math.max(...periods.map(p=>p.total), 1);
  return (
    <div style={styles.card}>
      <div style={styles.cardTitle}>Últimos 3 períodos</div>
      {periods.map((p, i) => (
        <div key={i} style={styles.trendRow}>
          <div style={styles.trendLabel}>{p.label}</div>
          <div style={styles.trendBarWrap}>
            <div style={{...styles.trendBar, width:`${(p.total/max)*100}%`}} />
          </div>
          <div style={styles.trendVal}>{formatSoles(p.total)}</div>
        </div>
      ))}
    </div>
  );
}

// ── Projection ───────────────────────────────────────────────────────────────
function Projection({ expenses, total, days, currentPeriod, budgets }) {
  const elapsed = Math.max(1, Math.round((new Date() - currentPeriod.start) / (1000*60*60*24)));
  const totalDays = Math.round((currentPeriod.end - currentPeriod.start) / (1000*60*60*24));
  const dailyRate = total / elapsed;
  const projected = dailyRate * totalDays;
  const totalBudget = CATEGORIES.reduce((s,c)=>s+(budgets[c.id]||0),0);
  return (
    <div>
      <div style={styles.projRow}><span>Días transcurridos:</span><strong>{elapsed}</strong></div>
      <div style={styles.projRow}><span>Gasto diario promedio:</span><strong>{formatSoles(dailyRate)}/día</strong></div>
      <div style={styles.projRow}><span>Proyección al cierre:</span><strong style={{color: totalBudget && projected > totalBudget ? "#FF6B6B" : "#82E0AA"}}>{formatSoles(projected)}</strong></div>
      {totalBudget > 0 && (
        <div style={styles.projRow}>
          <span>Presupuesto total:</span>
          <strong>{formatSoles(totalBudget)}</strong>
        </div>
      )}
      {totalBudget > 0 && projected > totalBudget && (
        <div style={styles.projAlert}>⚠️ Al ritmo actual superarías tu presupuesto en {formatSoles(projected - totalBudget)}</div>
      )}
    </div>
  );
}

// ── Styles ───────────────────────────────────────────────────────────────────
const styles = {
  root: { fontFamily:"'DM Sans',system-ui,sans-serif", background:"#0f0f1a", minHeight:"100vh", color:"#f0f0f0", display:"flex", flexDirection:"column", maxWidth:480, margin:"0 auto", position:"relative" },
  toast: { position:"fixed", top:16, left:"50%", transform:"translateX(-50%)", background:"#4ECDC4", color:"#0f0f1a", padding:"10px 20px", borderRadius:24, fontWeight:700, zIndex:999, fontSize:14, whiteSpace:"nowrap" },
  header: { background:"linear-gradient(135deg,#1a1a3e 0%,#0f0f1a 100%)", padding:"20px 16px 12px", borderBottom:"1px solid #2a2a4a" },
  headerTop: { display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:12 },
  appName: { fontSize:24, fontWeight:800, background:"linear-gradient(90deg,#4ECDC4,#BB8FCE)", WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent", letterSpacing:-1 },
  periodLabel: { fontSize:12, color:"#888", marginTop:2 },
  periodNav: { display:"flex", gap:4, alignItems:"center" },
  navBtn: { background:"#2a2a4a", border:"none", color:"#fff", borderRadius:8, padding:"4px 10px", cursor:"pointer", fontSize:16 },
  headerStats: { display:"flex", gap:16, justifyContent:"space-around" },
  stat: { textAlign:"center" },
  statVal: { fontSize:18, fontWeight:800, color:"#4ECDC4" },
  statLbl: { fontSize:11, color:"#888", marginTop:2 },
  globalBar: { height:6, background:"#2a2a4a", borderRadius:3, marginTop:12, overflow:"hidden" },
  globalBarFill: { height:"100%", borderRadius:3, transition:"width 0.5s" },
  content: { flex:1, padding:"12px 12px 80px", overflowY:"auto" },
  card: { background:"#1a1a2e", borderRadius:16, padding:16, marginBottom:12, border:"1px solid #2a2a4a" },
  cardTitle: { fontWeight:700, fontSize:15, marginBottom:12, color:"#fff" },
  row: { display:"flex", gap:8 },
  input: { background:"#0f0f1a", border:"1px solid #3a3a5a", borderRadius:10, padding:"10px 12px", color:"#f0f0f0", fontSize:15, width:"100%", marginBottom:8, boxSizing:"border-box", outline:"none" },
  inputLabel: { fontSize:12, color:"#888", marginBottom:4 },
  convertNote: { fontSize:12, color:"#4ECDC4", marginTop:-6, marginBottom:8, paddingLeft:4 },
  btn: { background:"linear-gradient(135deg,#4ECDC4,#45B7D1)", border:"none", borderRadius:12, padding:"12px 20px", color:"#0f0f1a", fontWeight:700, fontSize:15, cursor:"pointer", width:"100%", marginTop:4 },
  btnSecondary: { background:"#2a2a4a", border:"none", borderRadius:12, padding:"12px 20px", color:"#f0f0f0", fontWeight:600, fontSize:15, cursor:"pointer", flex:1 },
  empty: { color:"#555", textAlign:"center", padding:"20px 0", fontSize:14 },
  expenseRow: { display:"flex", alignItems:"center", gap:10, padding:"10px 0", borderBottom:"1px solid #2a2a4a" },
  catDot: { width:36, height:36, borderRadius:10, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, flexShrink:0 },
  expDesc: { flex:1, minWidth:0 },
  expName: { fontWeight:600, fontSize:14, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" },
  expMeta: { fontSize:11, color:"#888", marginTop:2 },
  expRight: { textAlign:"right", flexShrink:0 },
  expAmount: { fontWeight:700, fontSize:14, color:"#f0f0f0" },
  expAmountSmall: { fontSize:11, color:"#888" },
  expActions: { display:"flex", gap:4, justifyContent:"flex-end", marginTop:4 },
  iconBtn: { background:"none", border:"none", cursor:"pointer", fontSize:14, padding:2 },
  viewToggle: { display:"flex", gap:6, marginBottom:12 },
  toggleBtn: { flex:1, background:"#1a1a2e", border:"1px solid #2a2a4a", borderRadius:10, padding:"8px 4px", color:"#888", fontSize:12, cursor:"pointer" },
  toggleActive: { flex:1, background:"linear-gradient(135deg,#4ECDC4,#45B7D1)", border:"none", borderRadius:10, padding:"8px 4px", color:"#0f0f1a", fontSize:12, fontWeight:700, cursor:"pointer" },
  catRow: { marginBottom:12 },
  catRowTop: { display:"flex", justifyContent:"space-between", marginBottom:4, fontSize:14 },
  budgetBar: { height:6, background:"#2a2a4a", borderRadius:3, overflow:"hidden" },
  budgetBarFill: { height:"100%", borderRadius:3, transition:"width 0.5s" },
  budgetMeta: { fontSize:11, color:"#888", marginTop:3 },
  pctRow: { display:"flex", alignItems:"center", gap:8, padding:"6px 0", borderBottom:"1px solid #2a2a4a" },
  pctDot: { width:12, height:12, borderRadius:3, flexShrink:0 },
  pctLabel: { flex:1, fontSize:13 },
  pctValue: { fontWeight:700, fontSize:14, minWidth:45, textAlign:"right" },
  pctAmount: { color:"#888", fontSize:12, minWidth:75, textAlign:"right" },
  trendRow: { display:"flex", alignItems:"center", gap:8, marginBottom:10 },
  trendLabel: { width:60, fontSize:12, color:"#888", flexShrink:0 },
  trendBarWrap: { flex:1, height:20, background:"#2a2a4a", borderRadius:6, overflow:"hidden" },
  trendBar: { height:"100%", background:"linear-gradient(90deg,#4ECDC4,#BB8FCE)", borderRadius:6, transition:"width 0.5s" },
  trendVal: { width:80, fontSize:13, textAlign:"right", fontWeight:600 },
  budgetInputRow: { marginBottom:12 },
  budgetInputLabel: { fontSize:13, color:"#bbb", marginBottom:6 },
  currencyPrefix: { display:"flex", alignItems:"center", padding:"0 8px", color:"#4ECDC4", fontWeight:700, fontSize:15, background:"#0f0f1a", border:"1px solid #3a3a5a", borderRight:"none", borderRadius:"10px 0 0 10px" },
  budgetTotal: { textAlign:"right", fontWeight:700, fontSize:15, color:"#4ECDC4", padding:"8px 0", marginBottom:8 },
  aiSummary: { background:"#0f0f1a", borderRadius:10, padding:12, marginBottom:12, fontSize:14, lineHeight:1.8 },
  aiLoading: { textAlign:"center", color:"#888", padding:16, fontSize:14 },
  aiResult: { background:"#0f0f1a", borderRadius:10, padding:14, marginTop:12, fontSize:14, lineHeight:1.8 },
  aiLine: { padding:"4px 0", borderBottom:"1px solid #2a2a4a" },
  aiPara: { padding:"4px 0" },
  projRow: { display:"flex", justifyContent:"space-between", padding:"8px 0", borderBottom:"1px solid #2a2a4a", fontSize:14 },
  projAlert: { background:"rgba(255,107,107,0.1)", border:"1px solid #FF6B6B", borderRadius:10, padding:12, marginTop:12, fontSize:13, color:"#FF6B6B" },
  nav: { position:"fixed", bottom:0, left:"50%", transform:"translateX(-50%)", width:"100%", maxWidth:480, background:"#1a1a2e", borderTop:"1px solid #2a2a4a", display:"flex", padding:"8px 0 12px" },
  navItem: { flex:1, display:"flex", flexDirection:"column", alignItems:"center", background:"none", border:"none", cursor:"pointer", color:"#555", padding:"4px 0" },
  navItemActive: { flex:1, display:"flex", flexDirection:"column", alignItems:"center", background:"none", border:"none", cursor:"pointer", color:"#4ECDC4", padding:"4px 0" },
  navEmoji: { fontSize:20 },
  navLabel: { fontSize:10, marginTop:2 },
};
