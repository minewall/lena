import { useEffect, useState } from "react";
import { useAuth } from "../store/auth";
import { loadServices } from "../lib/brain";
import type { TenantService } from "@lena/shared/db";
import {
  BASE_INPUT_LABEL,
  BASE_LABEL,
  deleteGoal,
  formatGoalValue,
  fromBaseUnit,
  insertGoal,
  loadGoalsProgress,
  toBaseUnit,
  updateGoal,
  type GoalBase,
  type GoalProgress,
  type GoalScope,
} from "../lib/metas";
import { Button, Card, Field, Select, StatusPill, TextInput } from "../components/ui";

const BASES: GoalBase[] = ["receita", "quantidade", "horas"];

function monthRange(): { start: string; end: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const iso = (d: Date) => d.toLocaleDateString("en-CA"); // YYYY-MM-DD local
  return { start: iso(start), end: iso(end) };
}

export function Metas() {
  const tenantId = useAuth((s) => s.currentTenantId);
  const [goals, setGoals] = useState<GoalProgress[] | null>(null);
  const [services, setServices] = useState<TenantService[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<GoalProgress | "new" | null>(null);

  async function reload() {
    if (!tenantId) return;
    try {
      setError(null);
      const [g, s] = await Promise.all([
        loadGoalsProgress(tenantId),
        loadServices(tenantId),
      ]);
      setGoals(g);
      setServices(s);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    setGoals(null);
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  if (!tenantId) return null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl text-cafe">Metas</h1>
          <p className="mt-1 text-sm text-cafe-soft">
            Defina alvos de receita, atendimentos ou horas. O realizado vem da agenda.
          </p>
        </div>
        {editing === null ? (
          <Button onClick={() => setEditing("new")}>+ Nova meta</Button>
        ) : null}
      </div>

      {error ? <StatusPill kind="error">{error}</StatusPill> : null}

      {editing !== null ? (
        <GoalForm
          tenantId={tenantId}
          services={services}
          goal={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reload();
          }}
        />
      ) : null}

      {goals === null ? (
        <Card className="animate-pulse-soft text-cafe-soft">carregando…</Card>
      ) : goals.length === 0 && editing === null ? (
        <Card className="text-cafe-soft">
          <h2 className="font-display text-lg text-cafe">Nenhuma meta ainda</h2>
          <p className="mt-1 text-sm">
            Crie uma meta de receita, atendimentos ou horas para acompanhar o
            progresso do período.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(goals ?? []).map((g) => (
            <GoalCard key={g.id} g={g} onEdit={() => setEditing(g)} />
          ))}
        </div>
      )}
    </div>
  );
}

function pct(current: number, target: number): number {
  if (target <= 0) return 0;
  return Math.round((current / target) * 100);
}

function fmtPeriod(start: string, end: string): string {
  const f = (s: string) =>
    new Date(s + "T00:00:00").toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
  return `${f(start)} – ${f(end)}`;
}

function GoalCard({ g, onEdit }: { g: GoalProgress; onEdit: () => void }) {
  const p = pct(g.current_value, g.target_value);
  const done = p >= 100;
  const scopeLabel = g.scope === "servico" ? g.service_name ?? "Serviço" : "Agenda toda";

  return (
    <button
      type="button"
      onClick={onEdit}
      className="group flex flex-col rounded-[var(--radius-card)] border border-creme-edge bg-creme-soft p-5 text-left shadow-[0_18px_44px_-32px_rgba(36,27,21,0.3)] transition hover:border-terracota"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-display text-[15px] font-bold text-cafe">{g.title}</h3>
        <span className="shrink-0 rounded-full bg-creme-edge px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-cafe-muted">
          {BASE_LABEL[g.base]}
        </span>
      </div>
      <p className="mt-0.5 text-[11.5px] text-cafe-muted">
        {scopeLabel} · {fmtPeriod(g.period_start, g.period_end)}
      </p>

      <div className="mt-4 flex items-baseline gap-1.5">
        <span className="font-display text-[26px] font-bold tabular-nums text-cafe">
          {formatGoalValue(g.base, g.current_value)}
        </span>
        <span className="text-[12px] text-cafe-soft">
          de {formatGoalValue(g.base, g.target_value)}
        </span>
      </div>

      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-creme-edge">
        <div
          className="h-full rounded-full transition-all"
          style={{
            width: `${Math.min(100, p)}%`,
            backgroundColor: done ? "#599372" : "#E35B2E",
          }}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between text-[11.5px]">
        <span className={`font-semibold ${done ? "text-salvia" : "text-cafe-soft"}`}>
          {p}%{done ? " · meta batida" : ""}
        </span>
        <span className="text-cafe-muted opacity-0 transition group-hover:opacity-100">
          editar →
        </span>
      </div>
    </button>
  );
}

function GoalForm({
  tenantId,
  services,
  goal,
  onClose,
  onSaved,
}: {
  tenantId: string;
  services: TenantService[];
  goal: GoalProgress | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const init = monthRange();
  const [title, setTitle] = useState(goal?.title ?? "");
  const [scope, setScope] = useState<GoalScope>(goal?.scope ?? "agenda");
  const [serviceId, setServiceId] = useState<string>(goal?.service_id ?? "");
  const [base, setBase] = useState<GoalBase>(goal?.base ?? "receita");
  const [target, setTarget] = useState<string>(
    goal ? String(fromBaseUnit(goal.base, goal.target_value)) : "",
  );
  const [start, setStart] = useState(goal?.period_start ?? init.start);
  const [end, setEnd] = useState(goal?.period_end ?? init.end);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeServices = services.filter((s) => s.active);

  async function save() {
    setError(null);
    const targetNum = Number(target.replace(",", "."));
    if (!title.trim()) return setError("Dê um nome para a meta.");
    if (!targetNum || targetNum <= 0) return setError("Informe um alvo válido.");
    if (scope === "servico" && !serviceId) return setError("Escolha o serviço.");
    if (end < start) return setError("O fim do período é antes do início.");

    setBusy(true);
    try {
      const payload = {
        tenant_id: tenantId,
        title: title.trim(),
        scope,
        service_id: scope === "servico" ? serviceId : null,
        base,
        target_value: toBaseUnit(base, targetNum),
        period_start: start,
        period_end: end,
        position: goal?.position ?? 0,
      };
      if (goal) await updateGoal(goal.id, payload);
      else await insertGoal(payload);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!goal) return;
    if (!confirm(`Remover a meta "${goal.title}"?`)) return;
    setBusy(true);
    try {
      await deleteGoal(goal.id);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="font-display text-lg text-cafe">
        {goal ? "Editar meta" : "Nova meta"}
      </h2>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Nome">
          <TextInput
            value={title}
            placeholder="ex.: Receita de junho"
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label="Base">
          <Select value={base} onChange={(e) => setBase(e.target.value as GoalBase)}>
            {BASES.map((b) => (
              <option key={b} value={b}>
                {BASE_LABEL[b]}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Escopo">
          <Select
            value={scope}
            onChange={(e) => setScope(e.target.value as GoalScope)}
          >
            <option value="agenda">Agenda toda</option>
            <option value="servico">Um serviço</option>
          </Select>
        </Field>
        {scope === "servico" ? (
          <Field label="Serviço">
            <Select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
              <option value="">Escolha…</option>
              {activeServices.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label={BASE_INPUT_LABEL[base]}>
            <TextInput
              type="number"
              min={0}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </Field>
        )}

        {scope === "servico" ? (
          <Field label={BASE_INPUT_LABEL[base]}>
            <TextInput
              type="number"
              min={0}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </Field>
        ) : null}

        <Field label="Início">
          <TextInput type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Fim">
          <TextInput type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>

      {error ? (
        <div className="mt-3">
          <StatusPill kind="error">{error}</StatusPill>
        </div>
      ) : null}

      <div className="mt-4 flex items-center gap-3">
        <Button onClick={save} disabled={busy}>
          {busy ? "salvando…" : goal ? "Salvar" : "Criar meta"}
        </Button>
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          Cancelar
        </Button>
        {goal ? (
          <Button variant="danger" onClick={remove} disabled={busy}>
            Remover
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
