import type pg from "pg";

/**
 * Zerar a operação de uma empresa: ordens, respostas, fotos e áudios das respostas, auditoria,
 * envios dos celulares, registro de geração e códigos de ligar celular. Os setores voltam a
 * "não iniciados" (o gestor recomeça em Implantação).
 *
 * Fica: empresa, gestores, funcionários (com foto e setores), celulares autorizados, setores,
 * equipamentos (com foto) e o plano de atividades.
 */
export type Contagem = {
  ordens: number;
  itens: number;
  evidencias: number;
  envios: number;
  geracoes: number;
  codigos: number;
  setoresIniciados: number;
};

export type Resultado = Contagem & { arquivos: string[] };

const CONTAR = `
  select
    (select count(*) from public.work_order where company_id = $1)::int as ordens,
    (select count(*) from public.work_order_item where company_id = $1)::int as itens,
    (select count(*) from public.evidence where company_id = $1)::int as evidencias,
    (select count(*) from public.sync_op where company_id = $1)::int as envios,
    (select count(*) from public.generation_log where company_id = $1)::int as geracoes,
    (select count(*) from public.device_activation where company_id = $1)::int as codigos,
    (select count(*) from public.sector where company_id = $1 and start_date is not null)::int as "setoresIniciados"`;

export async function contarOperacao(db: pg.Client, empresa: string): Promise<Contagem> {
  const { rows } = await db.query(CONTAR, [empresa]);
  return rows[0] as Contagem;
}

/** Tudo numa transação. Os arquivos do Storage saem depois, por quem chamou (a lista vem no resultado). */
export async function zerarOperacao(db: pg.Client, empresa: string): Promise<Resultado> {
  await db.query("begin");
  try {
    const { rows: existe } = await db.query("select 1 from public.company where id = $1", [empresa]);
    if (!existe[0]) throw new Error(`Empresa não encontrada: ${empresa}`);
    const contagem = await contarOperacao(db, empresa);
    // As evidências apontam para itens de ordens da própria empresa (company_id coerente por gatilho).
    const { rows: arquivos } = await db.query("select storage_path from public.evidence where company_id = $1", [empresa]);
    // Cascata: itens, evidências e auditoria vão junto com a ordem.
    await db.query("delete from public.work_order where company_id = $1", [empresa]);
    await db.query("delete from public.sync_op where company_id = $1", [empresa]);
    await db.query("delete from public.generation_log where company_id = $1", [empresa]);
    await db.query("delete from public.device_activation where company_id = $1", [empresa]);
    // Sem início, o gerador diário não recria ordens: o gestor escolhe a nova data de início.
    await db.query("update public.sector set start_date = null, started_by = null where company_id = $1", [empresa]);
    await db.query("commit");
    return { ...contagem, arquivos: arquivos.map((r) => r.storage_path as string) };
  } catch (err) {
    await db.query("rollback").catch(() => {});
    throw err;
  }
}

/** Apaga do bucket "evidence" pela API do Storage, em lotes. Devolve quantos a API confirmou. */
export async function apagarArquivos(api: string, chave: string, caminhos: string[]): Promise<number> {
  let apagados = 0;
  for (let i = 0; i < caminhos.length; i += 100) {
    const lote = caminhos.slice(i, i + 100);
    const res = await fetch(`${api}/storage/v1/object/evidence`, {
      method: "DELETE",
      headers: { apikey: chave, authorization: `Bearer ${chave}`, "content-type": "application/json" },
      body: JSON.stringify({ prefixes: lote }),
    });
    if (!res.ok) throw new Error(`Storage respondeu ${res.status}: ${await res.text()}`);
    apagados += ((await res.json()) as unknown[]).length;
  }
  return apagados;
}
