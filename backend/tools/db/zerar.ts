import type pg from "pg";

/**
 * Zerar a operação de uma empresa: ordens, respostas, fotos e áudios das respostas, auditoria,
 * envios dos celulares, registro de geração e códigos de ligar celular. Os setores voltam a
 * "não iniciados" (o gestor recomeça em Implantação).
 *
 * Fica: empresa, gestores, funcionários (com foto e setores), celulares autorizados, setores,
 * equipamentos (com foto) e o plano de atividades. Para apagar também funcionários, celulares e
 * fotos, veja zerarTudo.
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

/** O que o zeramento completo apaga a mais: funcionários, celulares e as fotos do cadastro. */
export type ContagemDoCadastro = {
  funcionarios: number;
  celulares: number;
  fotosDeFuncionarios: number;
  fotosDeEquipamentos: number;
};

export type ResultadoCompleto = Resultado &
  ContagemDoCadastro & { fotosDeFuncionarioArquivos: string[]; fotosDeEquipamentoArquivos: string[] };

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

const CONTAR_CADASTRO = `
  select
    (select count(*) from public.worker where company_id = $1)::int as funcionarios,
    (select count(*) from public.device where company_id = $1)::int as celulares,
    (select count(*) from public.worker where company_id = $1 and photo_path is not null)::int as "fotosDeFuncionarios",
    (select count(*) from public.equipment where company_id = $1 and photo_path is not null)::int as "fotosDeEquipamentos"`;

export async function contarCadastro(db: pg.Client, empresa: string): Promise<ContagemDoCadastro> {
  const { rows } = await db.query(CONTAR_CADASTRO, [empresa]);
  return rows[0] as ContagemDoCadastro;
}

/** Dentro de uma transação aberta por quem chama. */
async function apagarOperacao(db: pg.Client, empresa: string): Promise<Resultado> {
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
  return { ...contagem, arquivos: arquivos.map((r) => r.storage_path as string) };
}

async function emTransacao<T>(db: pg.Client, fazer: () => Promise<T>): Promise<T> {
  await db.query("begin");
  try {
    const r = await fazer();
    await db.query("commit");
    return r;
  } catch (err) {
    await db.query("rollback").catch(() => {});
    throw err;
  }
}

/** Tudo numa transação. Os arquivos do Storage saem depois, por quem chamou (a lista vem no resultado). */
export async function zerarOperacao(db: pg.Client, empresa: string): Promise<Resultado> {
  return emTransacao(db, () => apagarOperacao(db, empresa));
}

/**
 * Zeramento completo, para um gestor novo começar do zero: a operação inteira e também todos os
 * funcionários (com crachá e setores), os celulares autorizados e as fotos de funcionários e de
 * equipamentos. Ficam a empresa, os gestores, os setores, os equipamentos e o plano de atividades.
 * Uma transação; os arquivos do Storage saem depois, por quem chamou.
 */
export async function zerarTudo(db: pg.Client, empresa: string): Promise<ResultadoCompleto> {
  return emTransacao(db, async () => {
    const operacao = await apagarOperacao(db, empresa);
    const cadastro = await contarCadastro(db, empresa);
    const fotosDeFuncionario = await db.query("select photo_path from public.worker where company_id = $1 and photo_path is not null", [empresa]);
    const fotosDeEquipamento = await db.query("select photo_path from public.equipment where company_id = $1 and photo_path is not null", [empresa]);
    // Nada mais aponta para os celulares; as ordens, envios e evidências que apontavam para os
    // funcionários já saíram acima. worker_sector vai em cascata.
    await db.query("delete from public.device where company_id = $1", [empresa]);
    await db.query("delete from public.worker where company_id = $1", [empresa]);
    await db.query("update public.equipment set photo_path = null where company_id = $1 and photo_path is not null", [empresa]);
    return {
      ...operacao,
      ...cadastro,
      fotosDeFuncionarioArquivos: fotosDeFuncionario.rows.map((r) => r.photo_path as string),
      fotosDeEquipamentoArquivos: fotosDeEquipamento.rows.map((r) => r.photo_path as string),
    };
  });
}

/** Apaga de um bucket pela API do Storage, em lotes. Devolve quantos a API confirmou. */
export async function apagarArquivos(api: string, chave: string, caminhos: string[], bucket = "evidence"): Promise<number> {
  let apagados = 0;
  for (let i = 0; i < caminhos.length; i += 100) {
    const lote = caminhos.slice(i, i + 100);
    const res = await fetch(`${api}/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers: { apikey: chave, authorization: `Bearer ${chave}`, "content-type": "application/json" },
      body: JSON.stringify({ prefixes: lote }),
    });
    if (!res.ok) throw new Error(`Storage respondeu ${res.status}: ${await res.text()}`);
    apagados += ((await res.json()) as unknown[]).length;
  }
  return apagados;
}
