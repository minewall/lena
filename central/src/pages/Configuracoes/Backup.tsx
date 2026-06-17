import { useState } from "react";
import { Button, Card, StatusPill } from "../../components/ui";
import { useAuth } from "../../store/auth";
import { loadClientes } from "../../lib/clientes";
import { addDays, loadAppointmentsForRange, startOfDay } from "../../lib/agenda";

/* Backup: exporta os dados do negócio em CSV (abre no Excel/Sheets). Roda no
   navegador — nada sai pra terceiros além do próprio download. */

function csvCell(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(
  rows: Record<string, unknown>[],
  headers: { key: string; label: string }[],
): string {
  const head = headers.map((h) => csvCell(h.label)).join(",");
  const body = rows
    .map((r) => headers.map((h) => csvCell(r[h.key])).join(","))
    .join("\n");
  return "﻿" + head + "\n" + body; // BOM → Excel reconhece acentos
}

function download(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const stamp = () => new Date().toISOString().slice(0, 10);

export function ConfiguracoesBackup() {
  const tenantId = useAuth((s) => s.currentTenantId);
  const [busy, setBusy] = useState<null | "clientes" | "agenda">(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function exportClientes() {
    if (!tenantId) return;
    setBusy("clientes"); setError(null); setMsg(null);
    try {
      const cs = await loadClientes(tenantId);
      const csv = toCsv(
        cs.map((c) => ({
          nome: c.name ?? "",
          telefone: c.phone_e164,
          tags: c.tags.join("; "),
          mensagens: c.total_messages,
          ultima_mensagem: c.last_message_at ?? "",
          proximo_agendamento: c.next_appointment ?? "",
          cadastrado_em: c.created_at,
        })),
        [
          { key: "nome", label: "Nome" },
          { key: "telefone", label: "Telefone" },
          { key: "tags", label: "Tags" },
          { key: "mensagens", label: "Mensagens" },
          { key: "ultima_mensagem", label: "Última mensagem" },
          { key: "proximo_agendamento", label: "Próximo agendamento" },
          { key: "cadastrado_em", label: "Cadastrado em" },
        ],
      );
      download(`clientes-${stamp()}.csv`, csv);
      setMsg(`${cs.length} cliente(s) exportado(s).`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function exportAgenda() {
    if (!tenantId) return;
    setBusy("agenda"); setError(null); setMsg(null);
    try {
      const from = addDays(startOfDay(new Date()), -365);
      const to = addDays(startOfDay(new Date()), 365);
      const appts = await loadAppointmentsForRange(tenantId, from, to);
      const csv = toCsv(
        appts.map((a) => {
          const d = new Date(a.starts_at);
          return {
            data: d.toLocaleDateString("pt-BR"),
            hora: d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
            cliente: a.contact?.name ?? a.customer_name ?? a.contact?.phone_e164 ?? "",
            servico: a.service?.name ?? "",
            profissional: a.staff?.name ?? "",
            status: a.status,
            origem: a.origin,
          };
        }),
        [
          { key: "data", label: "Data" },
          { key: "hora", label: "Hora" },
          { key: "cliente", label: "Cliente" },
          { key: "servico", label: "Serviço" },
          { key: "profissional", label: "Profissional" },
          { key: "status", label: "Status" },
          { key: "origem", label: "Origem" },
        ],
      );
      download(`agendamentos-${stamp()}.csv`, csv);
      setMsg(`${appts.length} agendamento(s) exportado(s) (1 ano para trás e para frente).`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <h2 className="font-display text-xl text-cafe">Backup e exportação</h2>
      <p className="mt-2 text-sm text-cafe-soft">
        Baixe os seus dados em CSV (abre no Excel ou Google Sheets). A exportação
        acontece no seu navegador.
      </p>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <Button variant="ghost" onClick={exportClientes} disabled={busy !== null}>
          {busy === "clientes" ? "Exportando…" : "⬇ Clientes (CSV)"}
        </Button>
        <Button variant="ghost" onClick={exportAgenda} disabled={busy !== null}>
          {busy === "agenda" ? "Exportando…" : "⬇ Agendamentos (CSV)"}
        </Button>
      </div>

      {msg ? <div className="mt-3"><StatusPill kind="saved">{msg}</StatusPill></div> : null}
      {error ? <div className="mt-3"><StatusPill kind="error">{error}</StatusPill></div> : null}

      <p className="mt-4 text-[12px] text-cafe-muted">
        As conversas completas seguem a política de retenção em Privacidade & LGPD.
      </p>
    </Card>
  );
}
