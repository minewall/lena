import { useEffect, useState } from "react";
import { useAuth } from "../../store/auth";
import {
  loadLoyaltyConfig,
  upsertLoyaltyConfig,
  type LoyaltyConfig,
} from "../../lib/fidelidade";
import { Button, Card, Field, StatusPill, TextInput, Textarea } from "../../components/ui";

type CfgFields = Omit<LoyaltyConfig, "tenant_id">;

const DEFAULT: CfgFields = {
  enabled: false,
  points_per_brl: 1,
  star_thresholds: [100, 300, 600, 1000, 2000],
  benefit_note: "",
};

export function CerebroFidelidade() {
  const tenantId = useAuth((s) => s.currentTenantId);
  const [cfg, setCfg] = useState<CfgFields | null>(null);
  const [thresholdsStr, setThresholdsStr] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    loadLoyaltyConfig(tenantId)
      .then((c) => {
        const base = c ?? { tenant_id: tenantId, ...DEFAULT };
        setCfg(base);
        setThresholdsStr((base.star_thresholds ?? []).join(", "));
      })
      .catch((e) => setError((e as Error).message));
  }, [tenantId]);

  if (!tenantId || !cfg) {
    return <Card className="text-cafe-soft animate-pulse-soft">carregando…</Card>;
  }

  function set<K extends keyof CfgFields>(key: K, value: CfgFields[K]) {
    setCfg((p) => (p ? { ...p, [key]: value } : p));
    setState("idle");
  }

  async function save() {
    if (!tenantId || !cfg) return;
    setState("saving");
    setError(null);
    try {
      const thresholds = thresholdsStr
        .split(/[,\s]+/)
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n > 0)
        .sort((a, b) => a - b);
      await upsertLoyaltyConfig({
        tenant_id: tenantId,
        enabled: cfg.enabled,
        points_per_brl: Number(cfg.points_per_brl) || 0,
        star_thresholds: thresholds,
        benefit_note: cfg.benefit_note?.trim() || null,
      });
      setCfg({ ...cfg, star_thresholds: thresholds });
      setThresholdsStr(thresholds.join(", "));
      setState("saved");
    } catch (e) {
      setError((e as Error).message);
      setState("error");
    }
  }

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="font-display text-xl text-cafe">Fidelidade</h2>
        <p className="mt-1 text-sm text-cafe-soft">
          O cliente acumula pontos por valor gasto (serviços realizados e vendas de
          produto) e sobe de estrela. A Lena cita saldo e benefício quando ajuda.
        </p>
      </div>

      <label className="flex items-center gap-2 text-sm text-cafe">
        <input
          type="checkbox"
          checked={cfg.enabled}
          onChange={(e) => set("enabled", e.target.checked)}
        />
        Programa de fidelidade ativo
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Pontos por R$ 1 gasto" hint="ex.: 1 = 1 ponto por real">
          <TextInput
            type="number"
            min={0}
            step={0.5}
            value={cfg.points_per_brl}
            onChange={(e) => set("points_per_brl", Number(e.target.value) || 0)}
          />
        </Field>
        <Field
          label="Faixas de estrela (pontos)"
          hint="crescente, separado por vírgula. ex.: 100, 300, 600"
        >
          <TextInput
            value={thresholdsStr}
            onChange={(e) => {
              setThresholdsStr(e.target.value);
              setState("idle");
            }}
          />
        </Field>
      </div>

      <Field label="Benefício (o que o cliente ganha)" hint="texto que a Lena pode citar">
        <Textarea
          rows={2}
          placeholder="ex.: a cada 5 estrelas, um serviço de cortesia"
          value={cfg.benefit_note ?? ""}
          onChange={(e) => set("benefit_note", e.target.value)}
        />
      </Field>

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={state === "saving"}>
          {state === "saving" ? "salvando…" : "Salvar"}
        </Button>
        {state === "saved" ? <StatusPill kind="saved">salvo</StatusPill> : null}
        {error ? <StatusPill kind="error">{error}</StatusPill> : null}
      </div>
    </Card>
  );
}
