import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { loadAttendanceReport, type AttendanceReport } from "../../lib/relatorios";
import { loadDashboardStats, type DashboardStats } from "../../lib/dashboard";
import { loadRecados, type Recado } from "../../lib/recados";
import { useAuth } from "../../store/auth";
import { LenaInline } from "../../components/LenaInline";
import { reportBySlug } from "./catalog";
import {
  Card,
  DESFECHO_LABEL,
  Empty,
  FunnelHeatmap,
  Panel,
  PeriodSelector,
  SENTIMENT_META,
  TIPO_LABEL,
} from "./parts";

export function RelatorioView() {
  const { slug } = useParams();
  const def = reportBySlug(slug);
  const tenantId = useAuth((s) => s.currentTenantId);
  const [days, setDays] = useState(30);

  if (!tenantId) return null;

  if (!def || def.status !== "ativo") {
    return (
      <div className="flex flex-col gap-4">
        <BackLink />
        <Card className="text-cafe-soft">
          {def
            ? "Esse relatório está em preparação."
            : "Relatório não encontrado."}
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <BackLink />
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-2xl" aria-hidden>
            {def.icon}
          </span>
          <div>
            <h1 className="text-2xl text-cafe">{def.title}</h1>
            <p className="text-[12.5px] text-cafe-soft">{def.blurb}</p>
          </div>
        </div>
        {slug !== "qualidade" ? (
          <PeriodSelector days={days} onChange={setDays} />
        ) : null}
      </div>

      {slug === "operacional" && <Operacional tenantId={tenantId} days={days} />}
      {slug === "comportamento" && <Comportamento tenantId={tenantId} days={days} />}
      {slug === "lena" && <AnaliseLena tenantId={tenantId} days={days} />}
      {slug === "qualidade" && <Qualidade tenantId={tenantId} />}
    </div>
  );
}

function BackLink() {
  return (
    <Link
      to="/relatorios"
      className="w-fit text-sm font-semibold text-terracota hover:text-terracota-dark"
    >
      ← Todos os relatórios
    </Link>
  );
}

/* hook simples de carga por período */
function useAttendance(tenantId: string, days: number) {
  const [report, setReport] = useState<AttendanceReport | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setState("loading");
    loadAttendanceReport(tenantId, days)
      .then((r) => { setReport(r); setState("ready"); })
      .catch((e) => { setError((e as Error).message); setState("error"); });
  }, [tenantId, days]);
  return { report, state, error };
}

function Loading() {
  return <Card className="animate-pulse-soft text-cafe-soft">carregando…</Card>;
}
function ErrorCard({ msg }: { msg: string }) {
  return <Card className="text-sm text-terracota-dark">{msg}</Card>;
}

/* ── Operacional: esforço + funil hora×tipo + off-hours ─────────────────── */
function Operacional({ tenantId, days }: { tenantId: string; days: number }) {
  const { report, state, error } = useAttendance(tenantId, days);
  const [dismissed, setDismissed] = useState(false);

  if (state === "loading") return <Loading />;
  if (state === "error") return <ErrorCard msg={error ?? "erro"} />;
  if (!report || report.total === 0) return <SemDados />;

  const offHours = (() => {
    const total = report.funnel.reduce((s, r) => s + r.n, 0);
    if (total === 0) return null;
    const off = report.funnel
      .filter((r) => r.hora < 8 || r.hora >= 19)
      .reduce((s, r) => s + r.n, 0);
    return { off, total, pct: Math.round((off / total) * 100) };
  })();

  return (
    <>
      {!dismissed && offHours && offHours.pct >= 15 ? (
        <LenaInline onDismiss={() => setDismissed(true)}>
          <b className="text-cafe">{offHours.pct}% das conversas</b> ({offHours.off} de{" "}
          {offHours.total}) chegaram fora do horário comercial. Foi quando eu atendi
          sozinha, sem ninguém perder a mensagem.
        </LenaInline>
      ) : null}

      <Panel title="Esforço até o desfecho" hint="Quantas trocas de mensagem até resolver">
        {report.effort.length === 0 ? (
          <Empty>Sem conversas no período.</Empty>
        ) : (
          <div className="flex flex-col divide-y divide-creme-edge">
            {report.effort.map((e) => (
              <div key={e.desfecho} className="flex items-center justify-between py-2.5">
                <div>
                  <div className="text-[13px] font-semibold text-cafe">
                    {DESFECHO_LABEL[e.desfecho] ?? e.desfecho}
                  </div>
                  <div className="text-[11.5px] text-cafe-muted">
                    {e.n} conversa{e.n === 1 ? "" : "s"}
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-display text-2xl font-bold tabular-nums text-cafe">
                    {e.trocas_medias}
                  </span>
                  <span className="ml-1 text-[11.5px] text-cafe-muted">trocas</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Quando e o que perguntam" hint="Conversas por horário e tipo de solicitação">
        {report.funnel.length === 0 ? (
          <Empty>Sem conversas para montar o funil ainda.</Empty>
        ) : (
          <FunnelHeatmap rows={report.funnel} />
        )}
      </Panel>
    </>
  );
}

/* ── Comportamento: sentimento + o que procuram ─────────────────────────── */
function Comportamento({ tenantId, days }: { tenantId: string; days: number }) {
  const { report, state, error } = useAttendance(tenantId, days);

  if (state === "loading") return <Loading />;
  if (state === "error") return <ErrorCard msg={error ?? "erro"} />;
  if (!report || report.total === 0) return <SemDados />;

  const totalSent = report.sentiment.reduce((s, r) => s + r.n, 0);
  const tipos = Object.entries(
    report.funnel.reduce<Record<string, number>>((acc, r) => {
      acc[r.tipo] = (acc[r.tipo] ?? 0) + r.n;
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);
  const totalTipo = tipos.reduce((s, [, n]) => s + n, 0);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Panel
        title="Sentimento dos clientes"
        hint={
          report.classificadas < report.total
            ? `${report.classificadas} de ${report.total} conversas classificadas`
            : `${report.classificadas} conversas`
        }
      >
        {totalSent === 0 ? (
          <Empty>Nenhuma conversa classificada ainda no período.</Empty>
        ) : (
          <div className="flex flex-col gap-3">
            {["positivo", "neutro", "negativo"].map((key) => {
              const row = report.sentiment.find((r) => r.sentiment === key);
              const n = row?.n ?? 0;
              const pct = Math.round((n / totalSent) * 100);
              const meta = SENTIMENT_META[key];
              return (
                <Bar key={key} label={meta.label} n={n} pct={pct} color={meta.color} />
              );
            })}
          </div>
        )}
      </Panel>

      <Panel title="O que procuram" hint="Tipo de solicitação nas conversas">
        {totalTipo === 0 ? (
          <Empty>Sem conversas classificadas no período.</Empty>
        ) : (
          <div className="flex flex-col gap-3">
            {tipos.map(([tipo, n]) => (
              <Bar
                key={tipo}
                label={TIPO_LABEL[tipo] ?? tipo}
                n={n}
                pct={Math.round((n / totalTipo) * 100)}
                color="#897866"
              />
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

function Bar({
  label,
  n,
  pct,
  color,
}: {
  label: string;
  n: number;
  pct: number;
  color: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[13px]">
        <span className="font-medium text-cafe">{label}</span>
        <span className="tabular-nums text-cafe-muted">
          {n} · {pct}%
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-creme-edge">
        <div
          className="h-full rounded-full"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

/* ── Análise da Lena: automação, resposta, custo ────────────────────────── */
function AnaliseLena({ tenantId, days }: { tenantId: string; days: number }) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setState("loading");
    loadDashboardStats(tenantId, days)
      .then((s) => { setStats(s); setState("ready"); })
      .catch((e) => { setError((e as Error).message); setState("error"); });
  }, [tenantId, days]);

  if (state === "loading") return <Loading />;
  if (state === "error") return <ErrorCard msg={error ?? "erro"} />;
  if (!stats) return <SemDados />;

  const autom =
    stats.messages_out > 0
      ? Math.round((stats.lena_out / stats.messages_out) * 100)
      : null;
  const resp = stats.avg_response_seconds > 0
    ? `${stats.avg_response_seconds.toFixed(0)}s`
    : "—";

  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      <Metric label="Automação" value={autom !== null ? `${autom}%` : "—"} hint="das respostas foram da Lena" />
      <Metric label="Tempo de resposta" value={resp} hint="média da Lena" />
      <Metric label="Respostas da Lena" value={stats.lena_out} hint={`${stats.operator_out} do operador`} />
      <Metric label="Custo de IA" value={`R$ ${stats.cost_brl_approx.toFixed(2)}`} hint="aprox. no período" />
    </div>
  );
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-creme-edge bg-creme-soft px-5 py-[18px] shadow-[0_18px_44px_-32px_rgba(36,27,21,0.3)]">
      <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-cafe-muted">
        {label}
      </div>
      <div className="mt-2 font-display text-[30px] font-bold leading-none tracking-tight tabular-nums text-cafe">
        {value}
      </div>
      {hint ? <div className="mt-1 text-xs text-cafe-soft">{hint}</div> : null}
    </div>
  );
}

/* ── Qualidade dos dados: reusa os sinais de qualidade dos Recados ───────── */
function Qualidade({ tenantId }: { tenantId: string }) {
  const [recados, setRecados] = useState<Recado[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadRecados(tenantId)
      .then((all) => setRecados(all.filter((r) => r.category === "qualidade")))
      .catch((e) => setError((e as Error).message));
  }, [tenantId]);

  if (error) return <ErrorCard msg={error} />;
  if (recados === null) return <Loading />;
  if (recados.length === 0) {
    return (
      <Card className="text-cafe-soft">
        <h2 className="font-display text-lg text-cafe">Tudo preenchido</h2>
        <p className="mt-1 text-sm">
          Eu tenho preço, estoque e dados do catálogo pra atender e vender bem.
        </p>
      </Card>
    );
  }

  return (
    <Panel title="O que falta preencher" hint="Lacunas que limitam o que eu consigo responder e oferecer">
      <ul className="flex flex-col divide-y divide-creme-edge">
        {recados.map((r) => (
          <li key={r.kind} className="flex items-center gap-3 py-3">
            <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
            <p className="min-w-0 flex-1 text-[13px] text-cafe-soft">{r.text}</p>
            <Link
              to={r.action.to}
              className="shrink-0 rounded-[9px] bg-amber-50 px-3 py-1.5 text-[12px] font-semibold text-amber-700 transition hover:bg-amber-400 hover:text-white"
            >
              {r.action.label}
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function SemDados() {
  return (
    <Card className="text-cafe-soft">
      <h2 className="font-display text-lg text-cafe">Ainda sem dados</h2>
      <p className="mt-1 text-sm">
        Quando a Lena começar a atender e as conversas forem encerradas, os
        indicadores aparecem aqui.
      </p>
    </Card>
  );
}
