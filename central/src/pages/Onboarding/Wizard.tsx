import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../store/auth";
import {
  deleteService,
  insertService,
  loadBrain,
  loadServices,
  updateBrain,
  updateService,
  type PaymentsConfig,
} from "../../lib/brain";
import {
  centsToBRLInput,
  parseBRLToCents,
  PAYMENT_METHODS,
  PIX_KEY_TYPES,
  SUGGESTED_SERVICES,
  suggestOnboarding,
} from "../../lib/onboarding";
import type { SegmentValue } from "../../lib/segments";
import { Button, Card, Field, Select, StatusPill, TextInput, Textarea } from "../../components/ui";

interface ServiceRow {
  id?: string;
  name: string;
  price: string;
  duration: string;
}

const STEPS = [
  { key: "negocio", label: "Negócio" },
  { key: "servicos", label: "Serviços" },
  { key: "pagamentos", label: "Pagamentos" },
  { key: "pronto", label: "Pronto" },
] as const;

export function OnboardingWizard() {
  const navigate = useNavigate();
  const tenantId = useAuth((s) => s.currentTenantId);

  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // step 1 — negócio
  const [name, setName] = useState("");
  const [hours, setHours] = useState("");
  const [promo, setPromo] = useState("");

  // entrevista por IA ("Lena entrevista o dono")
  const [segment, setSegment] = useState<SegmentValue>("outro");
  const [description, setDescription] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiDone, setAiDone] = useState(false);
  const [suggestedTone, setSuggestedTone] = useState<string | null>(null);

  // step 2 — serviços
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [initialIds, setInitialIds] = useState<string[]>([]);

  // step 3 — pagamentos
  const [methods, setMethods] = useState<string[]>([]);
  const [pixType, setPixType] = useState<string>(PIX_KEY_TYPES[0]);
  const [pixKey, setPixKey] = useState("");

  useEffect(() => {
    if (!tenantId) {
      navigate("/", { replace: true });
      return;
    }
    let alive = true;
    (async () => {
      try {
        const [brain, svc] = await Promise.all([loadBrain(tenantId), loadServices(tenantId)]);
        if (!alive) return;
        setName(brain.business_name ?? "");
        setHours(brain.hours ?? "");
        setPromo(brain.promo ?? "");
        const seg = (brain.segment ?? "outro") as SegmentValue;
        setSegment(seg);
        const pay = brain.payments ?? {};
        setMethods(Array.isArray(pay.methods) ? pay.methods : []);
        if (pay.pix_key_type) setPixType(pay.pix_key_type);
        if (pay.pix_key) setPixKey(pay.pix_key);

        if (svc.length > 0) {
          setServices(
            svc.map((s) => ({
              id: s.id,
              name: s.name,
              price: centsToBRLInput(s.price_cents),
              duration: s.duration_min != null ? String(s.duration_min) : "",
            })),
          );
          setInitialIds(svc.map((s) => s.id));
        } else {
          const sug = SUGGESTED_SERVICES[seg] ?? SUGGESTED_SERVICES.outro;
          setServices(
            sug.map((s) => ({
              name: s.name,
              price: centsToBRLInput(s.price_cents),
              duration: s.duration_min != null ? String(s.duration_min) : "",
            })),
          );
        }
      } catch (e) {
        if (alive) setError((e as Error).message ?? String(e));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [tenantId, navigate]);

  function setServiceField(i: number, field: keyof ServiceRow, value: string) {
    setServices((rows) => rows.map((r, idx) => (idx === i ? { ...r, [field]: value } : r)));
  }
  function addServiceRow() {
    setServices((rows) => [...rows, { name: "", price: "", duration: "" }]);
  }
  function removeServiceRow(i: number) {
    setServices((rows) => rows.filter((_, idx) => idx !== i));
  }
  function toggleMethod(m: string) {
    setMethods((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));
  }

  async function runSuggest() {
    const desc = description.trim();
    if (desc.length < 3) return;
    setAiError(null);
    setAiLoading(true);
    try {
      const s = await suggestOnboarding({ segment, name, description: desc });
      if (s.hours) setHours(s.hours);
      if (s.promo) setPromo(s.promo);
      if (s.tone) setSuggestedTone(s.tone);
      if (s.services && s.services.length > 0) {
        setServices(
          s.services.map((sv) => ({
            name: sv.name,
            price: centsToBRLInput(sv.price_cents ?? null),
            duration: sv.duration_min != null ? String(sv.duration_min) : "",
          })),
        );
      }
      setAiDone(true);
    } catch (e) {
      setAiError((e as Error).message ?? "não consegui sugerir agora");
    } finally {
      setAiLoading(false);
    }
  }

  async function persistServices(tid: string) {
    const curIds = services.filter((s) => s.id).map((s) => s.id as string);
    for (const id of initialIds.filter((id) => !curIds.includes(id))) {
      await deleteService(id);
    }
    const kept: ServiceRow[] = [];
    const newIds: string[] = [];
    let pos = 0;
    for (const row of services) {
      const nm = row.name.trim();
      if (!nm) continue;
      const price_cents = parseBRLToCents(row.price);
      const d = parseInt(row.duration, 10);
      const duration_min = Number.isFinite(d) && d > 0 ? d : null;
      if (row.id) {
        await updateService(row.id, { name: nm, price_cents, duration_min, position: pos });
        newIds.push(row.id);
        kept.push({ id: row.id, name: nm, price: row.price, duration: row.duration });
      } else {
        const created = await insertService({
          tenant_id: tid,
          name: nm,
          price_cents,
          duration_min,
          position: pos,
          active: true,
        });
        newIds.push(created.id);
        kept.push({ id: created.id, name: nm, price: row.price, duration: row.duration });
      }
      pos++;
    }
    setInitialIds(newIds);
    setServices(kept);
  }

  async function saveStep(tid: string) {
    if (step === 0) {
      const patch: Record<string, unknown> = { hours: hours.trim(), promo: promo.trim() };
      if (name.trim()) patch.business_name = name.trim();
      if (suggestedTone) patch.tone = suggestedTone;
      await updateBrain(tid, patch);
    } else if (step === 1) {
      await persistServices(tid);
    } else if (step === 2) {
      const payments: PaymentsConfig = {
        methods,
        pix_key_type: pixKey.trim() ? pixType : undefined,
        pix_key: pixKey.trim() || undefined,
      };
      await updateBrain(tid, { payments });
    }
  }

  async function go(next: number, save: boolean) {
    if (!tenantId) return;
    setError(null);
    if (save) {
      setSaving(true);
      try {
        await saveStep(tenantId);
      } catch (e) {
        setError((e as Error).message ?? String(e));
        setSaving(false);
        return;
      }
      setSaving(false);
    }
    setStep(next);
  }

  async function finish() {
    if (tenantId) {
      try {
        await updateBrain(tenantId, { onboarding_completed: true });
      } catch {
        // não trava o usuário no wizard se o flag falhar
      }
    }
    navigate("/", { replace: true });
  }

  const filledServices = services.filter((s) => s.name.trim()).length;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-creme text-cafe-soft">
        carregando…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-creme">
      <div className="mx-auto max-w-2xl px-6 py-10">
        <p className="text-sm text-cafe-muted">Configuração inicial</p>
        <h1 className="mt-1 font-display text-3xl text-cafe">Vamos preparar a Lena</h1>
        <p className="mt-2 text-cafe-soft">
          Alguns passos rápidos e ela já começa a atender no perfil do seu negócio.
          Você refina tudo depois no Cérebro.
        </p>

        {/* progresso */}
        <div className="mt-8 flex items-center gap-2">
          {STEPS.map((s, i) => (
            <div key={s.key} className="flex flex-1 flex-col gap-1.5">
              <div
                className={`h-1.5 rounded-full ${i <= step ? "bg-terracota" : "bg-creme-edge"}`}
              />
              <span
                className={`text-xs ${i === step ? "text-cafe" : "text-cafe-muted"}`}
              >
                {s.label}
              </span>
            </div>
          ))}
        </div>

        <Card className="mt-6">
          {step === 0 && (
            <div className="flex flex-col gap-4">
              <h2 className="font-display text-xl text-cafe">Sobre o negócio</h2>

              <div className="rounded-xl border border-creme-edge bg-salvia-soft p-4">
                <p className="text-sm font-medium text-cafe">Deixa a Lena preencher pra você</p>
                <p className="mt-1 text-xs text-cafe-soft">
                  Conte em poucas linhas o que seu negócio faz. Eu sugiro horários,
                  serviços e o tom certo, e você revisa tudo abaixo.
                </p>
                <Textarea
                  className="mt-2 w-full"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex.: Salão de beleza em Pinheiros, foco em coloração e corte feminino. Abro de terça a sábado, das 9h às 19h."
                />
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <Button onClick={runSuggest} disabled={aiLoading || description.trim().length < 3}>
                    {aiLoading ? "preparando…" : "Preparar com a Lena"}
                  </Button>
                  {aiDone ? <StatusPill kind="saved">preenchi abaixo, revise</StatusPill> : null}
                  {aiError ? <span className="text-xs text-terracota-dark">{aiError}</span> : null}
                </div>
              </div>

              <Field label="Nome do negócio">
                <TextInput value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label="Horário de funcionamento" hint="Como a Lena deve informar quando estão abertos.">
                <TextInput
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  placeholder="Ex.: segunda a sexta, das 9h às 19h; sábado até 13h"
                />
              </Field>
              <Field label="Promoção atual (opcional)">
                <Textarea
                  value={promo}
                  onChange={(e) => setPromo(e.target.value)}
                  placeholder="Ex.: 10% off na primeira visita"
                />
              </Field>
            </div>
          )}

          {step === 1 && (
            <div className="flex flex-col gap-4">
              <h2 className="font-display text-xl text-cafe">Serviços</h2>
              <p className="text-sm text-cafe-soft">
                Já deixei alguns sugeridos pro seu segmento. Ajuste nome, preço e
                duração, ou adicione os seus. Deixe o preço em branco para "sob consulta".
              </p>
              <div className="flex flex-col gap-2">
                {services.map((row, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <TextInput
                      value={row.name}
                      onChange={(e) => setServiceField(i, "name", e.target.value)}
                      placeholder="Nome do serviço"
                      className="flex-1"
                    />
                    <TextInput
                      value={row.price}
                      onChange={(e) => setServiceField(i, "price", e.target.value)}
                      placeholder="R$"
                      className="w-24"
                    />
                    <TextInput
                      value={row.duration}
                      onChange={(e) => setServiceField(i, "duration", e.target.value)}
                      placeholder="min"
                      className="w-20"
                    />
                    <Button variant="danger" onClick={() => removeServiceRow(i)}>
                      remover
                    </Button>
                  </div>
                ))}
              </div>
              <Button variant="ghost" className="self-start" onClick={addServiceRow}>
                + Adicionar serviço
              </Button>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-4">
              <h2 className="font-display text-xl text-cafe">Pagamentos</h2>
              <p className="text-sm text-cafe-soft">
                Como o cliente pode pagar. A Lena nunca pede dados de cartão pelo WhatsApp.
              </p>
              <div className="flex flex-col gap-2">
                <span className="text-sm text-cafe-soft">Formas aceitas</span>
                <div className="flex flex-wrap gap-2">
                  {PAYMENT_METHODS.map((m) => {
                    const on = methods.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => toggleMethod(m)}
                        className={`rounded-full border px-3 py-1.5 text-sm transition ${
                          on
                            ? "border-terracota bg-terracota text-white"
                            : "border-creme-edge bg-white text-cafe hover:bg-creme-soft"
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex gap-2">
                <Field label="Tipo de chave Pix (opcional)">
                  <Select value={pixType} onChange={(e) => setPixType(e.target.value)}>
                    {PIX_KEY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Chave Pix (opcional)">
                  <TextInput value={pixKey} onChange={(e) => setPixKey(e.target.value)} />
                </Field>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <h2 className="font-display text-xl text-cafe">Tudo pronto 🎉</h2>
              <p className="text-sm text-cafe-soft">
                A Lena já tem o essencial pra atender:
              </p>
              <ul className="flex flex-col gap-1 text-sm text-cafe">
                <li>• Negócio: {name.trim() || "—"}</li>
                <li>• Serviços cadastrados: {filledServices}</li>
                <li>• Formas de pagamento: {methods.length > 0 ? methods.join(", ") : "—"}</li>
              </ul>
              <p className="text-sm text-cafe-soft">
                Quando quiser, refine tom de voz, local, equipe, FAQ e fidelidade na
                seção <Link to="/cerebro" className="text-terracota-dark underline">Cérebro</Link>.
              </p>
            </div>
          )}
        </Card>

        {error ? <p className="mt-3 text-sm text-terracota-dark">{error}</p> : null}

        {/* navegação */}
        <div className="mt-6 flex items-center justify-between">
          <div>
            {step > 0 && step < STEPS.length - 1 ? (
              <Button variant="ghost" onClick={() => go(step - 1, false)} disabled={saving}>
                Voltar
              </Button>
            ) : null}
          </div>
          <div className="flex items-center gap-3">
            {saving ? <StatusPill kind="saving">salvando…</StatusPill> : null}
            {step < STEPS.length - 1 ? (
              <>
                {step > 0 ? (
                  <Button variant="ghost" onClick={() => go(step + 1, false)} disabled={saving}>
                    Pular
                  </Button>
                ) : null}
                <Button onClick={() => go(step + 1, true)} disabled={saving}>
                  {saving ? "salvando…" : "Avançar"}
                </Button>
              </>
            ) : (
              <Button onClick={finish}>Ir para o painel</Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
