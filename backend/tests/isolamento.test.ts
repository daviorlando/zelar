// Uma empresa não alcança os dados da outra. Só no Supabase local, com logins de verdade.
// Uso: npm run test:db (com as variáveis de frontend/.env.test exportadas).
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect, ehLocal } from "../tools/db/client";
import { zerarOperacao, zerarTudo } from "../tools/db/zerar";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const PUBLICA = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const SECRETA = process.env.SUPABASE_SECRET_KEY ?? "";

let db: pg.Client;
type Empresa = { id: string; token: string; worker: string; equipamento: string; ordem: string; item: string; userId: string };
let a: Empresa;
let b: Empresa;

const rest = (caminho: string, token: string | null, init: RequestInit = {}) =>
  fetch(`${API}/rest/v1/${caminho}`, {
    ...init,
    headers: { apikey: PUBLICA, "content-type": "application/json", Prefer: "return=representation", ...(token ? { authorization: `Bearer ${token}` } : {}), ...init.headers },
  });
const rpc = (nome: string, args: unknown, token: string) => rest(`rpc/${nome}`, token, { method: "POST", body: JSON.stringify(args) });

async function criarEmpresa(sufixo: string): Promise<Empresa> {
  const email = `gestor-${sufixo}-${randomUUID().slice(0, 8)}@teste.local`;
  const senha = "senha-de-teste-123";
  const criada = await fetch(`${API}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: SECRETA, authorization: `Bearer ${SECRETA}`, "content-type": "application/json" },
    body: JSON.stringify({ email, password: senha, email_confirm: true }),
  }).then((r) => r.json());
  const { rows: [empresa] } = await db.query("insert into public.company (name) values ($1) returning id", [`Empresa ${sufixo}`]);
  await db.query("insert into public.app_user (user_id, company_id, role) values ($1, $2, 'manager')", [criada.id, empresa.id]);
  await db.query("insert into public.sector (company_id, code, name) values ($1, 'A', 'Setor A')", [empresa.id]);
  const { rows: [eq] } = await db.query(
    "insert into public.equipment (company_id, tag, name, sector_code) values ($1, 'A - MESMA', 'Mesma tag', 'A') returning id",
    [empresa.id],
  );
  const { rows: [plano] } = await db.query(
    `insert into public.plan_item (company_id, source_sheet, source_row, sector_code, frequency, equipment_id, activity, instruction_kind, item_type)
     values ($1, 'aba', 1, 'A', 'weekly', $2, 'Olhar', 'olhar', 'inspection') returning id`,
    [empresa.id, eq.id],
  );
  const { rows: [w] } = await db.query(
    "insert into public.worker (company_id, name, pin, badge_token) values ($1, $2, '{1,2,3,9}', $3) returning id",
    [empresa.id, `Funcionário ${sufixo}`, randomUUID()],
  );
  await db.query("insert into public.worker_sector (worker_id, sector_code) values ($1, 'A')", [w.id]);
  const { rows: [ordem] } = await db.query(
    `insert into public.work_order (equipment_id, sector_code, frequency, period_start, period_end, due_date)
     values ($1, 'A', 'weekly', current_date, current_date + 6, current_date + 6) returning id`,
    [eq.id],
  );
  const { rows: [item] } = await db.query("insert into public.work_order_item (work_order_id, plan_item_id) values ($1, $2) returning id", [ordem.id, plano.id]);
  const sessao = await fetch(`${API}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: PUBLICA, "content-type": "application/json" },
    body: JSON.stringify({ email, password: senha }),
  }).then((r) => r.json());
  if (!sessao.access_token) throw new Error(`Login do gestor falhou: ${JSON.stringify(sessao)}`);
  return { id: empresa.id, token: sessao.access_token, worker: w.id, equipamento: eq.id, ordem: ordem.id, item: item.id, userId: criada.id };
}

beforeAll(async () => {
  if (!process.env.SUPABASE_DB_URL || !ehLocal(process.env.SUPABASE_DB_URL) || !ehLocal(API)) {
    throw new Error("Este teste só roda no Supabase local: exporte as variáveis de frontend/.env.test.");
  }
  db = await connect();
  a = await criarEmpresa("A");
  b = await criarEmpresa("B");
});

afterAll(async () => {
  await db?.end();
});

describe("o banco não tem porta aberta", () => {
  it("nenhuma política ficou com using (true)", async () => {
    const { rows } = await db.query(
      `select schemaname, tablename, policyname from pg_policies
       where (schemaname = 'public' or (schemaname = 'storage' and policyname like 'gestor%'))
         and (qual = 'true' or with_check = 'true')`,
    );
    expect(rows).toEqual([]);
  });

  it("toda tabela com company_id tem RLS ligado", async () => {
    const { rows } = await db.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       join pg_attribute a on a.attrelid = c.oid and a.attname = 'company_id'
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("anônimo não executa nenhuma função que ignora o RLS", async () => {
    const { rows } = await db.query(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')`,
    );
    expect(rows).toEqual([]);
  });

  it("gestor não chama as funções internas", async () => {
    const r = await rpc("ajustar_ordens_da_empresa", { empresa: b.id }, a.token);
    expect(r.ok).toBe(false);
    const s = await rpc("sincronizar", { funcionario: b.worker, operacoes: [] }, a.token);
    expect(s.ok).toBe(false);
  });
});

describe("ler", () => {
  for (const tabela of ["worker", "equipment", "plan_item", "work_order", "work_order_item", "sector", "worker_sector", "company", "app_user"]) {
    it(`${tabela}: só enxerga a própria empresa`, async () => {
      const r = await rest(`${tabela}?select=*`, a.token);
      expect(r.status).toBe(200);
      const linhas = (await r.json()) as Record<string, string>[];
      expect(linhas.length).toBeGreaterThan(0);
      const dono = (l: Record<string, string>) => (tabela === "company" ? l.id : l.company_id);
      expect(linhas.every((l) => dono(l) === a.id)).toBe(true);
    });
  }

  it("sem login não lê nada", async () => {
    const r = await rest("worker?select=id", null);
    const linhas = r.ok ? ((await r.json()) as unknown[]) : [];
    expect(linhas).toEqual([]);
  });
});

describe("escrever na outra empresa", () => {
  it("não altera funcionário", async () => {
    const r = await rest(`worker?id=eq.${b.worker}`, a.token, { method: "PATCH", body: JSON.stringify({ name: "invadido" }) });
    expect(await r.json()).toEqual([]);
    const { rows } = await db.query("select name from public.worker where id = $1", [b.worker]);
    expect(rows[0].name).toBe("Funcionário B");
  });

  it("não cria linha em nome dela", async () => {
    const r = await rest("worker", a.token, { method: "POST", body: JSON.stringify({ company_id: b.id, name: "x", pin: [1, 2, 3, 4], badge_token: randomUUID() }) });
    expect(r.ok).toBe(false);
  });

  it("não aponta para o funcionário nem para a máquina dela", async () => {
    const setor = await rest("worker_sector", a.token, { method: "POST", body: JSON.stringify({ worker_id: b.worker, sector_code: "A" }) });
    expect(setor.ok).toBe(false);
    const comp = await rest("equipment", a.token, { method: "POST", body: JSON.stringify({ tag: "A - INVASOR", sector_code: "A", parent_id: b.equipamento }) });
    expect(comp.ok).toBe(false);
    const atribuir = await rest(`work_order?id=eq.${a.ordem}`, a.token, { method: "PATCH", body: JSON.stringify({ assigned_worker_id: b.worker }) });
    expect(atribuir.ok).toBe(false);
  });

  it("não cancela ordem nem mexe em auditoria dela", async () => {
    await rest(`work_order?id=eq.${b.ordem}`, a.token, { method: "PATCH", body: JSON.stringify({ status: "cancelled", cancel_reason: "x" }) });
    const { rows } = await db.query("select status from public.work_order where id = $1", [b.ordem]);
    expect(rows[0].status).toBe("open");
    const audit = await rest("audit_log", a.token, { method: "POST", body: JSON.stringify({ actor: a.userId, action: "cancelar", work_order_id: b.ordem }) });
    expect(audit.ok).toBe(false);
  });
});

describe("funções", () => {
  it("liberar_impedimento não alcança a outra empresa", async () => {
    await db.query("update public.work_order set status = 'blocked' where id = $1", [b.ordem]);
    const r = await rpc("liberar_impedimento", { ordem: b.ordem, resolucao: "x" }, a.token);
    expect(r.ok).toBe(false);
    await db.query("update public.work_order set status = 'open' where id = $1", [b.ordem]);
  });

  it("validar, devolver e cancelar não alcançam a outra empresa", async () => {
    await db.query("update public.work_order set status = 'awaiting_validation' where id = $1", [b.ordem]);
    expect((await rpc("validar_ordem", { ordem: b.ordem, aceita_pulados: true }, a.token)).ok).toBe(false);
    expect((await rpc("devolver_ordem", { ordem: b.ordem, motivo: "x" }, a.token)).ok).toBe(false);
    expect((await rpc("cancelar_ordem", { ordem: b.ordem, motivo: "x" }, a.token)).ok).toBe(false);
    const { rows } = await db.query("select status from public.work_order where id = $1", [b.ordem]);
    expect(rows[0].status).toBe("awaiting_validation");
    await db.query("update public.work_order set status = 'open' where id = $1", [b.ordem]);
  });

  it("mudança de situação pela API fica na auditoria, com o gestor como autor", async () => {
    await db.query("update public.work_order set status = 'awaiting_validation' where id = $1", [a.ordem]);
    await rest(`work_order?id=eq.${a.ordem}`, a.token, { method: "PATCH", body: JSON.stringify({ status: "done" }) });
    const { rows } = await db.query("select actor, action from public.audit_log where work_order_id = $1 order by id desc limit 1", [a.ordem]);
    expect(rows[0]).toEqual({ actor: a.userId, action: "validar" });
    await db.query("update public.work_order set status = 'open' where id = $1", [a.ordem]);
  });

  it("recalcular_ordem não muda a outra empresa", async () => {
    await db.query("update public.work_order set status = 'blocked' where id = $1", [b.ordem]);
    await rpc("recalcular_ordem", { ordem: b.ordem }, a.token);
    const { rows } = await db.query("select status from public.work_order where id = $1", [b.ordem]);
    expect(rows[0].status).toBe("blocked");
    await db.query("update public.work_order set status = 'open' where id = $1", [b.ordem]);
  });

  it("desfazer_inicio_setor com o mesmo código só afeta a própria empresa", async () => {
    await db.query("update public.sector set start_date = current_date where company_id = $1", [b.id]);
    await rpc("desfazer_inicio_setor", { setor: "A" }, a.token);
    const { rows } = await db.query("select start_date from public.sector where company_id = $1", [b.id]);
    expect(rows[0].start_date).not.toBeNull();
    const ordem = await db.query("select 1 from public.work_order where id = $1", [b.ordem]);
    expect(ordem.rowCount).toBe(1);
  });

  it("gerar_ordens ignora a empresa pedida e usa a do gestor", async () => {
    const periodos = [{ sector_code: "A", frequency: "weekly", period_start: "2030-01-07", period_end: "2030-01-13" }];
    const r = await rpc("gerar_ordens", { periodos, origem: "manual", empresa: b.id }, a.token);
    expect(r.ok).toBe(true);
    const { rows } = await db.query("select company_id from public.work_order where period_start = '2030-01-07' and company_id = any($1)", [[a.id, b.id]]);
    expect(rows.map((l) => l.company_id)).toEqual([a.id]);
  });

  it("funcionário não responde ordem de outra empresa, mesmo no mesmo setor", async () => {
    const { rows } = await db.query("select * from public.sincronizar($1, $2)", [
      a.worker,
      JSON.stringify([{ opId: randomUUID(), type: "answer", itemId: b.item, result: "ok", deviceTime: new Date().toISOString() }]),
    ]);
    expect(rows[0].status).toBe("rejected");
    const item = await db.query("select result from public.work_order_item where id = $1", [b.item]);
    expect(item.rows[0].result).toBeNull();
  });

  it("empresa desativada perde o acesso na hora", async () => {
    await db.query("update public.company set active = false where id = $1", [b.id]);
    const r = await rest("worker?select=id", b.token);
    expect(await r.json()).toEqual([]);
    await db.query("update public.company set active = true where id = $1", [b.id]);
  });
});

describe("correções do teste com vários agentes", () => {
  it("gestor desativado perde o acesso com o token ainda válido", async () => {
    const c = await criarEmpresa("desativado");
    expect((await (await rest("worker?select=id", c.token)).json()).length).toBeGreaterThan(0);
    await db.query("update auth.users set banned_until = now() + interval '1 day' where id = $1", [c.userId]);
    expect(await (await rest("worker?select=id", c.token)).json()).toEqual([]);
  });

  it("foto só aponta para a pasta da própria linha", async () => {
    const r = await rest(`equipment?id=eq.${a.equipamento}`, a.token, { method: "PATCH", body: JSON.stringify({ photo_path: `${b.equipamento}/1.jpg` }) });
    expect(r.ok).toBe(false);
  });

  it("gestor não lê nem troca o token do aparelho, nem cria código longo", async () => {
    const { rows: [d] } = await db.query("insert into public.device (company_id, name, token_hash) values ($1, 'x', $2) returning id", [a.id, randomUUID()]);
    expect((await rest("device?select=token_hash", a.token)).ok).toBe(false);
    expect((await rest(`device?id=eq.${d.id}`, a.token, { method: "PATCH", body: JSON.stringify({ token_hash: "x" }) })).ok).toBe(false);
    const longo = await rest("device_activation", a.token, { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ code_hash: randomUUID(), name: "x", expires_at: "2099-01-01" }) });
    expect(longo.ok).toBe(false);
    await rest(`device?id=eq.${d.id}`, a.token, { method: "PATCH", body: JSON.stringify({ revoked_at: new Date().toISOString() }) });
    const volta = await rest(`device?id=eq.${d.id}`, a.token, { method: "PATCH", body: JSON.stringify({ revoked_at: null }) });
    expect(volta.ok).toBe(false);
  });

  it("foto não sai da pasta da própria linha com '..' nem com outra barra", async () => {
    for (const ruim of [`${a.equipamento}/../${b.equipamento}/1.jpg`, `${a.equipamento}/..`, `${a.equipamento}/x/1.jpg`, `${a.equipamento}/.oculto`, `${a.equipamento}/`]) {
      const r = await rest(`equipment?id=eq.${a.equipamento}`, a.token, { method: "PATCH", body: JSON.stringify({ photo_path: ruim }) });
      expect(r.ok, ruim).toBe(false);
      const w = await rest(`worker?id=eq.${a.worker}`, a.token, { method: "PATCH", body: JSON.stringify({ photo_path: ruim.replace(a.equipamento, a.worker) }) });
      expect(w.ok, ruim).toBe(false);
    }
    // Os caminhos que o painel grava continuam valendo.
    const e = await rest(`equipment?id=eq.${a.equipamento}`, a.token, { method: "PATCH", body: JSON.stringify({ photo_path: `${a.equipamento}/1764000000000.jpg` }) });
    expect(e.ok).toBe(true);
    const w = await rest(`worker?id=eq.${a.worker}`, a.token, { method: "PATCH", body: JSON.stringify({ photo_path: `${a.worker}/1764000000000` }) });
    expect(w.ok).toBe(true);
    await db.query("update public.equipment set photo_path = null where id = $1", [a.equipamento]);
    await db.query("update public.worker set photo_path = null where id = $1", [a.worker]);
  });

  it("gestor não grava código pela API: o erro não revela código de outra empresa", async () => {
    const existente = randomUUID();
    await db.query("insert into public.device_activation (code_hash, company_id, name, expires_at) values ($1, $2, 'x', now() + interval '10 minutes')", [existente, b.id]);
    const curto = new Date(Date.now() + 600_000).toISOString();
    const repetido = await rest("device_activation", a.token, { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ code_hash: existente, name: "x", expires_at: curto }) });
    const novo = await rest("device_activation", a.token, { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ code_hash: randomUUID(), name: "x", expires_at: curto }) });
    expect(repetido.ok).toBe(false);
    expect(repetido.status).toBe(novo.status);
    expect((await repetido.json()).code).toBe((await novo.json()).code);
    // A tela de Celulares ainda lê os códigos da própria empresa.
    expect((await rest("device_activation?select=name,expires_at,used_at", a.token)).ok).toBe(true);
  });

  it("limite de ativação: só a rota reserva tentativas, e cada reserva conta a anterior", async () => {
    expect((await rpc("reservar_tentativa_de_ativacao", { ip: "x" }, a.token)).ok).toBe(false);
    const ip = randomUUID();
    const { rows: [um] } = await db.query("select * from public.reservar_tentativa_de_ativacao($1)", [ip]);
    const { rows: [dois] } = await db.query("select * from public.reservar_tentativa_de_ativacao($1)", [ip]);
    expect([um.tentativas, dois.tentativas]).toEqual([1, 2]);
    await db.query("delete from public.activation_attempt where ip_hash = $1", [ip]);
  });

  it("anônimo não tem permissão em tabela nenhuma, e ninguém faz TRUNCATE", async () => {
    const { rows } = await db.query(
      `select table_name, grantee, privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and (grantee = 'anon' or (grantee = 'authenticated' and privilege_type = 'TRUNCATE'))`,
    );
    expect(rows).toEqual([]);
  });

  it("operação ruim não derruba o lote, e reenvio repete a recusa", async () => {
    const c = await criarEmpresa("lote");
    const hora = new Date().toISOString();
    const ruim = randomUUID();
    const lote = [
      { opId: ruim, type: "answer", itemId: c.item, result: "talvez", deviceTime: hora },
      { opId: randomUUID(), type: "answer", itemId: "nao-e-uuid", result: "ok", deviceTime: hora },
      { opId: randomUUID(), type: "answer", itemId: c.item, deviceTime: hora },
      { opId: randomUUID(), type: "finish", orderId: c.ordem, deviceTime: hora },
      { opId: randomUUID(), type: "answer", itemId: c.item, result: "ok", deviceTime: hora },
    ];
    const { rows } = await db.query("select * from public.sincronizar($1, $2)", [c.worker, JSON.stringify(lote)]);
    expect(rows.map((l) => l.status)).toEqual(["rejected", "rejected", "rejected", "rejected", "accepted"]);
    const { rows: de_novo } = await db.query("select * from public.sincronizar($1, $2)", [c.worker, JSON.stringify([lote[0]])]);
    expect(de_novo[0].status).toBe("rejected");
    expect(de_novo[0].motivo).toBe("dados inválidos");
    const item = await db.query("select result from public.work_order_item where id = $1", [c.item]);
    expect(item.rows[0].result).toBe("ok");
  });

  it("mesmo opId em duas empresas não colide", async () => {
    const x = await criarEmpresa("opa");
    const y = await criarEmpresa("opb");
    const opId = randomUUID();
    const op = (item: string) => JSON.stringify([{ opId, type: "answer", itemId: item, result: "ok", deviceTime: new Date().toISOString() }]);
    const r1 = await db.query("select * from public.sincronizar($1, $2)", [x.worker, op(x.item)]);
    const r2 = await db.query("select * from public.sincronizar($1, $2)", [y.worker, op(y.item)]);
    expect([r1.rows[0].status, r2.rows[0].status]).toEqual(["accepted", "accepted"]);
  });
});

describe("storage", () => {
  const enviar = (bucket: string, caminho: string, token: string) =>
    fetch(`${API}/storage/v1/object/${bucket}/${caminho}`, {
      method: "POST",
      headers: { apikey: PUBLICA, authorization: `Bearer ${token}`, "content-type": "image/jpeg" },
      body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
    });

  it("envia para a pasta da própria empresa e não para a da outra", async () => {
    expect((await enviar("equipment-photos", `${a.equipamento}/1.jpg`, a.token)).ok).toBe(true);
    expect((await enviar("equipment-photos", `${b.equipamento}/1.jpg`, a.token)).ok).toBe(false);
    expect((await enviar("worker-photos", `${a.worker}/1.jpg`, a.token)).ok).toBe(true);
    expect((await enviar("worker-photos", `${b.worker}/1.jpg`, a.token)).ok).toBe(false);
  });

  it("não baixa a foto da outra empresa", async () => {
    await enviar("equipment-photos", `${b.equipamento}/2.jpg`, b.token);
    const r = await fetch(`${API}/storage/v1/object/equipment-photos/${b.equipamento}/2.jpg`, {
      headers: { apikey: PUBLICA, authorization: `Bearer ${a.token}` },
    });
    expect(r.ok).toBe(false);
  });
});

describe("cadastro", () => {
  it("cadastro público está desligado", async () => {
    const r = await fetch(`${API}/auth/v1/signup`, {
      method: "POST",
      headers: { apikey: PUBLICA, "content-type": "application/json" },
      body: JSON.stringify({ email: `invasor-${randomUUID().slice(0, 8)}@teste.local`, password: "senha-de-teste-123" }),
    });
    expect(r.ok).toBe(false);
  });
});

describe("regras novas", () => {
  it("atividade diária ativa é recusada", async () => {
    const r = await rest("plan_item", a.token, {
      method: "POST",
      body: JSON.stringify({ sector_code: "A", frequency: "daily", equipment_id: a.equipamento, activity: "x", instruction_kind: "x", item_type: "inspection" }),
    });
    expect(r.ok).toBe(false);
  });

  it("PIN aceita o 9 e recusa valor fora de 0 a 9", async () => {
    const r = await rest(`worker?id=eq.${a.worker}`, a.token, { method: "PATCH", body: JSON.stringify({ pin: [9, 9, 9, 10] }) });
    expect(r.ok).toBe(false);
    const ok = await rest(`worker?id=eq.${a.worker}`, a.token, { method: "PATCH", body: JSON.stringify({ pin: [9, 9, 9, 9] }) });
    expect(ok.ok).toBe(true);
  });

  it("item pulado não impede concluir", async () => {
    const op = (x: object) => ({ opId: randomUUID(), deviceTime: new Date().toISOString(), ...x });
    const { rows } = await db.query("select * from public.sincronizar($1, $2)", [
      // Empresa B: o teste de desfazer o início apagou as ordens da A, como devia.
      b.worker,
      JSON.stringify([op({ type: "answer", itemId: b.item, result: "skipped" }), op({ type: "finish", orderId: b.ordem })]),
    ]);
    expect(rows.map((l) => l.status)).toEqual(["accepted", "accepted"]);
    const ordem = await db.query("select status from public.work_order where id = $1", [b.ordem]);
    expect(ordem.rows[0].status).toBe("awaiting_validation");
  });
});

describe("sincronização", () => {
  const sincronizar = async (worker: string, ops: object[]) =>
    (await db.query("select * from public.sincronizar($1, $2)", [worker, JSON.stringify(ops)])).rows as { op_id: string; status: string; motivo: string | null }[];
  const resposta = (itemId: string, result: string, quando: number) => ({ opId: randomUUID(), type: "answer", itemId, result, deviceTime: new Date(quando).toISOString() });
  const colega = async (c: Empresa) => {
    const { rows: [w] } = await db.query("insert into public.worker (company_id, name, pin, badge_token) values ($1, 'Colega', '{4,5,6,7}', $2) returning id", [c.id, randomUUID()]);
    await db.query("insert into public.worker_sector (worker_id, sector_code) values ($1, 'A')", [w.id]);
    return w.id as string;
  };

  it("funcionário desativado: o lote fica recusado e guardado para o gestor", async () => {
    const c = await criarEmpresa("saiu");
    await db.query("update public.worker set active = false where id = $1", [c.worker]);
    const op = resposta(c.item, "ok", Date.now());
    const r = await sincronizar(c.worker, [op]);
    expect(r.map((l) => [l.status, l.motivo])).toEqual([["rejected", "funcionário desativado"]]);
    const { rows } = await db.query("select status, reason from public.sync_op where company_id = $1 and op_id = $2", [c.id, op.opId]);
    expect(rows).toEqual([{ status: "rejected", reason: "funcionário desativado" }]);
    const item = await db.query("select result from public.work_order_item where id = $1", [c.item]);
    expect(item.rows[0].result).toBeNull();
  });

  it("celular atrasado não troca nem desfaz a resposta do colega", async () => {
    const c = await criarEmpresa("atrasado");
    const outro = await colega(c);
    const agora = Date.now();
    expect((await sincronizar(c.worker, [resposta(c.item, "ok", agora)]))[0].status).toBe("accepted");

    const velha = await sincronizar(outro, [resposta(c.item, "problem", agora - 5 * 60_000)]);
    expect(velha.map((l) => [l.status, l.motivo])).toEqual([["ignored", "item já tem resposta mais nova"]]);
    const desfazer = await sincronizar(outro, [{ opId: randomUUID(), type: "clear", itemId: c.item }]);
    expect(desfazer.map((l) => [l.status, l.motivo])).toEqual([["ignored", "item respondido por outro funcionário"]]);
    const { rows } = await db.query("select result, executed_by from public.work_order_item where id = $1", [c.item]);
    expect(rows[0]).toEqual({ result: "ok", executed_by: c.worker });
    const { rows: guardadas } = await db.query("select status from public.sync_op where worker_id = $1", [outro]);
    expect(guardadas.map((l) => l.status)).toEqual(["ignored", "ignored"]);

    // Relógio do colega até 2 min atrasado: a resposta que chegou depois vale.
    expect((await sincronizar(outro, [resposta(c.item, "problem", agora - 60_000)]))[0].status).toBe("accepted");
    const depois = await db.query("select result from public.work_order_item where id = $1", [c.item]);
    expect(depois.rows[0].result).toBe("problem");
  });

  it("desfazer apaga as fotos do item", async () => {
    const c = await criarEmpresa("foto");
    await sincronizar(c.worker, [resposta(c.item, "problem", Date.now())]);
    await db.query(
      "insert into public.evidence (work_order_item_id, kind, storage_path, sha256, size_bytes, uploaded_by) values ($1, 'photo', $2, 'x', 1, $3)",
      [c.item, `${c.item}/photo-${randomUUID()}.jpg`, c.worker],
    );
    expect((await sincronizar(c.worker, [{ opId: randomUUID(), type: "clear", itemId: c.item }]))[0].status).toBe("accepted");
    const { rowCount } = await db.query("select 1 from public.evidence where work_order_item_id = $1", [c.item]);
    expect(rowCount).toBe(0);
  });

  it("resposta que não muda a situação ainda toca a ordem (o quadro recebe o evento)", async () => {
    const c = await criarEmpresa("quieta");
    const agora = Date.now();
    await sincronizar(c.worker, [resposta(c.item, "ok", agora)]);
    const { rows: [antes] } = await db.query("select status, updated_at from public.work_order where id = $1", [c.ordem]);
    expect(antes.status).toBe("in_progress");
    await sincronizar(c.worker, [resposta(c.item, "problem", agora + 1000)]);
    const { rows: [depois] } = await db.query("select status, updated_at from public.work_order where id = $1", [c.ordem]);
    expect(depois.status).toBe("in_progress");
    expect(depois.updated_at.getTime()).toBeGreaterThan(antes.updated_at.getTime());
  });

  it("resumo do setor conta no banco e só da própria empresa", async () => {
    const c = await criarEmpresa("resumo");
    const ler = async () => (await (await rest("resumo_do_setor?select=*", c.token)).json()) as Record<string, unknown>[];
    expect(await ler()).toEqual([
      { company_id: c.id, code: "A", equipamentos: 1, atividades: 1, responsaveis: 1, ordens_por_frequencia: { weekly: 1 }, tocado: false },
    ]);
    await sincronizar(c.worker, [resposta(c.item, "ok", Date.now())]);
    expect((await ler())[0].tocado).toBe(true);
    const anonimo = await rest("resumo_do_setor?select=code", null);
    expect(anonimo.ok ? await anonimo.json() : []).toEqual([]);
  });
});

describe("zerar a operação de uma empresa", () => {
  it("apaga ordens, respostas, envios e códigos só dela, e mantém o cadastro", async () => {
    const c = await criarEmpresa("zerar");
    const outra = await criarEmpresa("intacta");
    await db.query("update public.sector set start_date = current_date where company_id = any($1)", [[c.id, outra.id]]);
    await db.query("update public.worker set photo_path = $2 where id = $1", [c.worker, `${c.worker}/1.jpg`]);
    await db.query("update public.equipment set photo_path = $2 where id = $1", [c.equipamento, `${c.equipamento}/1.jpg`]);
    await db.query("insert into public.device (company_id, name, token_hash) values ($1, 'celular', $2)", [c.id, randomUUID()]);
    await db.query("insert into public.device_activation (code_hash, company_id, name, expires_at) values ($1, $2, 'x', now() + interval '10 minutes')", [randomUUID(), c.id]);
    for (const e of [c, outra]) {
      await db.query("select * from public.sincronizar($1, $2)", [e.worker, JSON.stringify([{ opId: randomUUID(), type: "answer", itemId: e.item, result: "problem", deviceTime: new Date().toISOString() }])]);
      await db.query(
        "insert into public.evidence (work_order_item_id, kind, storage_path, sha256, size_bytes, uploaded_by) values ($1, 'photo', $2, 'x', 1, $3)",
        [e.item, `${e.item}/photo-zerar.jpg`, e.worker],
      );
    }
    const contar = async (id: string) =>
      (await db.query(
        `select (select count(*) from public.work_order where company_id = $1)::int as ordens,
                (select count(*) from public.evidence where company_id = $1)::int as fotos,
                (select count(*) from public.sync_op where company_id = $1)::int as envios,
                (select count(*) from public.device_activation where company_id = $1)::int as codigos,
                (select count(*) from public.sector where company_id = $1 and start_date is not null)::int as iniciados,
                (select count(*) from public.worker where company_id = $1 and photo_path is not null)::int as fotos_funcionarios,
                (select count(*) from public.worker_sector ws join public.worker w on w.id = ws.worker_id where w.company_id = $1)::int as setores_funcionarios,
                (select count(*) from public.equipment where company_id = $1)::int as equipamentos,
                (select count(*) from public.plan_item where company_id = $1)::int as atividades,
                (select count(*) from public.device where company_id = $1)::int as celulares`,
        [id],
      )).rows[0];
    const antesOutra = await contar(outra.id);

    const r = await zerarOperacao(db, c.id);
    expect(r.ordens).toBe(1);
    expect(r.arquivos).toEqual([`${c.item}/photo-zerar.jpg`]);
    expect(await contar(c.id)).toEqual({
      ordens: 0, fotos: 0, envios: 0, codigos: 0, iniciados: 0,
      fotos_funcionarios: 1, setores_funcionarios: 1, equipamentos: 1, atividades: 1, celulares: 1,
    });
    const { rows: [eq] } = await db.query("select photo_path from public.equipment where id = $1", [c.equipamento]);
    expect(eq.photo_path).toBe(`${c.equipamento}/1.jpg`);
    expect(await contar(outra.id)).toEqual(antesOutra);
  });
});

describe("zerar tudo de uma empresa", () => {
  it("apaga também funcionários, celulares e fotos, mantém setores, equipamentos e plano, e não toca na outra", async () => {
    const c = await criarEmpresa("tudo");
    const outra = await criarEmpresa("tudo-intacta");
    await db.query("update public.sector set start_date = current_date where company_id = any($1)", [[c.id, outra.id]]);
    for (const e of [c, outra]) {
      await db.query("update public.worker set photo_path = $2 where id = $1", [e.worker, `${e.worker}/1`]);
      await db.query("update public.equipment set photo_path = $2 where id = $1", [e.equipamento, `${e.equipamento}/1.jpg`]);
      await db.query("insert into public.device (company_id, name, token_hash) values ($1, 'celular', $2)", [e.id, randomUUID()]);
      await db.query("select * from public.sincronizar($1, $2)", [e.worker, JSON.stringify([{ opId: randomUUID(), type: "answer", itemId: e.item, result: "ok", deviceTime: new Date().toISOString() }])]);
      await db.query(
        "insert into public.evidence (work_order_item_id, kind, storage_path, sha256, size_bytes, uploaded_by) values ($1, 'photo', $2, 'x', 1, $3)",
        [e.item, `${e.item}/photo-tudo.jpg`, e.worker],
      );
    }
    const contar = async (id: string) =>
      (await db.query(
        `select (select count(*) from public.work_order where company_id = $1)::int as ordens,
                (select count(*) from public.sync_op where company_id = $1)::int as envios,
                (select count(*) from public.worker where company_id = $1)::int as funcionarios,
                (select count(*) from public.worker_sector ws join public.worker w on w.id = ws.worker_id where w.company_id = $1)::int as setores_funcionarios,
                (select count(*) from public.device where company_id = $1)::int as celulares,
                (select count(*) from public.equipment where company_id = $1 and photo_path is not null)::int as fotos_equipamentos,
                (select count(*) from public.sector where company_id = $1 and start_date is not null)::int as iniciados,
                (select count(*) from public.sector where company_id = $1)::int as setores,
                (select count(*) from public.equipment where company_id = $1)::int as equipamentos,
                (select count(*) from public.plan_item where company_id = $1)::int as atividades,
                (select count(*) from public.app_user where company_id = $1)::int as gestores`,
        [id],
      )).rows[0];
    const antesOutra = await contar(outra.id);

    const r = await zerarTudo(db, c.id);
    expect(r.funcionarios).toBe(1);
    expect(r.celulares).toBe(1);
    expect(r.arquivos).toEqual([`${c.item}/photo-tudo.jpg`]);
    expect(r.fotosDeFuncionarioArquivos).toEqual([`${c.worker}/1`]);
    expect(r.fotosDeEquipamentoArquivos).toEqual([`${c.equipamento}/1.jpg`]);
    expect(await contar(c.id)).toEqual({
      ordens: 0, envios: 0, funcionarios: 0, setores_funcionarios: 0, celulares: 0, fotos_equipamentos: 0, iniciados: 0,
      setores: 1, equipamentos: 1, atividades: 1, gestores: 1,
    });
    expect(await contar(outra.id)).toEqual(antesOutra);
  });
});

describe("acesso com troca de senha pendente", () => {
  const admin = (caminho: string, init: RequestInit) =>
    fetch(`${API}/auth/v1/admin/${caminho}`, {
      ...init,
      headers: { apikey: SECRETA, authorization: `Bearer ${SECRETA}`, "content-type": "application/json", ...init.headers },
    });
  const entrar = async (email: string) =>
    (await fetch(`${API}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: PUBLICA, "content-type": "application/json" },
      body: JSON.stringify({ email, password: "senha-de-teste-123" }),
    }).then((r) => r.json())) as { access_token?: string; refresh_token?: string };

  it("o RLS não mostra nem grava nada da empresa até a pessoa criar a senha", async () => {
    const c = await criarEmpresa("troca");
    const { rows: [conta] } = await db.query("select email from auth.users where id = $1", [c.userId]);
    await admin(`users/${c.userId}`, { method: "PUT", body: JSON.stringify({ app_metadata: { trocar_senha: true } }) });
    const pendente = (await entrar(conta.email)).access_token!;
    expect(await (await rest("worker?select=id", pendente)).json()).toEqual([]);
    expect(await (await rest("work_order?select=id", pendente)).json()).toEqual([]);
    const grava = await rest(`worker?id=eq.${c.worker}`, pendente, { method: "PATCH", body: JSON.stringify({ name: "Invadido" }) });
    expect(grava.ok ? await grava.json() : []).toEqual([]);
    const { rows: [w] } = await db.query("select name from public.worker where id = $1", [c.worker]);
    expect(w.name).not.toBe("Invadido");

    await admin(`users/${c.userId}`, { method: "PUT", body: JSON.stringify({ app_metadata: { trocar_senha: false } }) });
    const liberado = (await entrar(conta.email)).access_token!;
    expect(await (await rest("worker?select=id", liberado)).json()).toEqual([{ id: c.worker }]);
  });

  it("só o servidor derruba sessões, e derrubar invalida o token de renovação", async () => {
    const c = await criarEmpresa("sessoes");
    const { rows: [conta] } = await db.query("select email from auth.users where id = $1", [c.userId]);
    const sessao = await entrar(conta.email);
    const recusada = await rpc("encerrar_sessoes", { conta: c.userId }, sessao.access_token!);
    expect(recusada.ok).toBe(false);
    expect((await db.query("select count(*)::int as n from auth.sessions where user_id = $1", [c.userId])).rows[0].n).toBeGreaterThan(0);

    const pelaChave = await fetch(`${API}/rest/v1/rpc/encerrar_sessoes`, {
      method: "POST",
      headers: { apikey: SECRETA, authorization: `Bearer ${SECRETA}`, "content-type": "application/json" },
      body: JSON.stringify({ conta: c.userId }),
    });
    expect(pelaChave.ok).toBe(true);
    expect((await db.query("select count(*)::int as n from auth.sessions where user_id = $1", [c.userId])).rows[0].n).toBe(0);
    // O token de acesso ainda não venceu, mas a sessão dele acabou: não vê mais a empresa.
    expect(await (await rest("worker?select=id", sessao.access_token!)).json()).toEqual([]);
    const renovar = await fetch(`${API}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: PUBLICA, "content-type": "application/json" },
      body: JSON.stringify({ refresh_token: sessao.refresh_token }),
    });
    expect(renovar.ok).toBe(false);
  });

  it("o limite de login conta por chave e não é chamável pelo gestor", async () => {
    const chave = `teste-${randomUUID()}`;
    let ultima = 0;
    for (let i = 0; i < 11; i++) {
      ultima = (await db.query("select tentativas from public.reservar_tentativa_de_login($1)", [chave])).rows[0].tentativas;
    }
    expect(ultima).toBe(11);
    const outra = (await db.query("select tentativas from public.reservar_tentativa_de_login($1)", [`${chave}-outra`])).rows[0].tentativas;
    expect(outra).toBe(1);
    const recusada = await rpc("reservar_tentativa_de_login", { chave }, a.token);
    expect(recusada.ok).toBe(false);
  });
});
