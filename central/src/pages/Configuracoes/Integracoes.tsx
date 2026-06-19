import { useEffect, useState } from "react";
import { useAuth } from "../../store/auth";
import {
  ADDON_CATALOG,
  loadTenantAddons,
  registerAddonInterest,
  removeAddon,
  type AddonCategory,
  type AddonDef,
  type AddonStatus,
} from "../../lib/addons";
import { Button, Card, StatusPill } from "../../components/ui";

const CATEGORIES: AddonCategory[] = ["Agenda", "Pagamentos", "Reputação", "Produtividade"];

export function ConfiguracoesIntegracoes() {
  const tenantId = useAuth((s) => s.currentTenantId);
  const [state, setState] = useState<Record<string, AddonStatus>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    setLoading(true);
    loadTenantAddons(tenantId)
      .then(setState)
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, [tenantId]);

  if (!tenantId) return null;

  async function toggleInterest(key: string) {
    if (!tenantId) return;
    setBusy(key);
    setError(null);
    const has = state[key] === "interesse";
    try {
      if (has) {
        await removeAddon(tenantId, key);
        setState((s) => {
          const n = { ...s };
          delete n[key];
          return n;
        });
      } else {
        await registerAddonInterest(tenantId, key);
        setState((s) => ({ ...s, [key]: "interesse" }));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return <Card className="text-cafe-soft animate-pulse-soft">carregando…</Card>;
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="text-sm text-cafe-soft">
        Conecte a Lena às ferramentas que você já usa. Estamos liberando as
        integrações aos poucos. Marque <b className="text-cafe">tenho interesse</b> nas
        que fazem sentido pro seu negócio, que isso nos ajuda a priorizar quais entram primeiro.
      </Card>

      {error ? <p className="text-sm text-terracota-dark">{error}</p> : null}

      {CATEGORIES.map((cat) => {
        const items = ADDON_CATALOG.filter((a) => a.category === cat);
        if (items.length === 0) return null;
        return (
          <section key={cat} className="flex flex-col gap-3">
            <h2 className="font-display text-lg text-cafe">{cat}</h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {items.map((addon) => (
                <AddonCard
                  key={addon.key}
                  addon={addon}
                  interested={state[addon.key] === "interesse"}
                  busy={busy === addon.key}
                  onToggle={() => toggleInterest(addon.key)}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function AddonCard({
  addon,
  interested,
  busy,
  onToggle,
}: {
  addon: AddonDef;
  interested: boolean;
  busy: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-creme-edge bg-creme-soft p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-base text-cafe">{addon.name}</h3>
        <span className="shrink-0 rounded-full bg-creme-edge px-2.5 py-1 text-xs text-cafe-soft">
          {addon.availability === "disponivel" ? "Disponível" : "Em breve"}
        </span>
      </div>
      <p className="flex-1 text-sm text-cafe-soft">{addon.description}</p>
      <div className="flex items-center gap-3">
        <Button variant={interested ? "ghost" : "primary"} onClick={onToggle} disabled={busy}>
          {busy ? "salvando…" : interested ? "Remover interesse" : "Tenho interesse"}
        </Button>
        {interested ? <StatusPill kind="saved">interesse registrado</StatusPill> : null}
      </div>
    </div>
  );
}
