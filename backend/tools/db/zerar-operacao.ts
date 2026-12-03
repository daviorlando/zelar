// Zera a operação de uma empresa e mantém o cadastro (veja tools/db/zerar.ts).
// Uso: npm run db:zerar-operacao -- --empresa=<uuid>                     (só conta, não apaga)
//      npm run db:zerar-operacao -- --empresa=<uuid> --confirmar         (apaga)
//      npm run db:zerar-operacao -- --empresa=<uuid> --tudo [--confirmar]
//        --tudo: também funcionários, celulares e fotos de funcionários e equipamentos.
import { connect } from "./client";
import {
  apagarArquivos,
  contarCadastro,
  contarOperacao,
  zerarOperacao,
  zerarTudo,
  type Contagem,
  type ContagemDoCadastro,
} from "./zerar";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mostrar(c: Contagem) {
  console.log(`  ordens: ${c.ordens} (itens: ${c.itens})`);
  console.log(`  fotos e áudios das respostas: ${c.evidencias}`);
  console.log(`  envios dos celulares: ${c.envios}`);
  console.log(`  registros de geração: ${c.geracoes}`);
  console.log(`  códigos de ligar celular: ${c.codigos}`);
  console.log(`  setores iniciados (voltam a "não iniciado"): ${c.setoresIniciados}`);
}

function mostrarCadastro(c: ContagemDoCadastro) {
  console.log(`  funcionários (com crachá e setores): ${c.funcionarios}`);
  console.log(`  celulares autorizados: ${c.celulares}`);
  console.log(`  fotos de funcionários: ${c.fotosDeFuncionarios}`);
  console.log(`  fotos de equipamentos: ${c.fotosDeEquipamentos}`);
}

async function main() {
  const empresa = process.argv.find((a) => a.startsWith("--empresa="))?.slice("--empresa=".length).trim();
  const confirmar = process.argv.includes("--confirmar");
  const tudo = process.argv.includes("--tudo");
  if (!empresa || !UUID.test(empresa)) {
    console.error("Uso: npm run db:zerar-operacao -- --empresa=<uuid> [--tudo] [--confirmar]");
    process.exit(1);
  }
  const db = await connect();
  try {
    const { rows } = await db.query("select name from public.company where id = $1", [empresa]);
    if (!rows[0]) throw new Error(`Empresa não encontrada: ${empresa}`);
    const fica = await db.query(
      `select (select count(*) from public.worker where company_id = $1)::int as funcionarios,
              (select count(*) from public.device where company_id = $1 and revoked_at is null)::int as celulares,
              (select count(*) from public.sector where company_id = $1)::int as setores,
              (select count(*) from public.equipment where company_id = $1)::int as equipamentos,
              (select count(*) from public.plan_item where company_id = $1)::int as atividades,
              (select count(*) from public.app_user where company_id = $1)::int as gestores`,
      [empresa],
    );
    const f = fica.rows[0];
    console.log(`Empresa: ${rows[0].name}${tudo ? " (zeramento completo)" : ""}`);
    if (tudo) {
      console.log(`Fica: ${f.gestores} gestores, ${f.setores} setores, ${f.equipamentos} equipamentos e ${f.atividades} atividades (sem fotos).`);
    } else {
      console.log(`Fica: ${f.funcionarios} funcionários, ${f.celulares} celulares autorizados, ${f.equipamentos} equipamentos, ${f.atividades} atividades (com as fotos).`);
    }

    if (!confirmar) {
      console.log("Seria apagado:");
      mostrar(await contarOperacao(db, empresa));
      if (tudo) mostrarCadastro(await contarCadastro(db, empresa));
      console.log("Nada foi apagado. Para apagar de vez, repita com --confirmar.");
      return;
    }

    const api = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const chave = process.env.SUPABASE_SECRET_KEY;
    const lotes: Array<[string, string[]]> = [];
    if (tudo) {
      const r = await zerarTudo(db, empresa);
      console.log("Apagado:");
      mostrar(r);
      mostrarCadastro(r);
      lotes.push(["evidence", r.arquivos], ["worker-photos", r.fotosDeFuncionarioArquivos], ["equipment-photos", r.fotosDeEquipamentoArquivos]);
    } else {
      const r = await zerarOperacao(db, empresa);
      console.log("Apagado:");
      mostrar(r);
      lotes.push(["evidence", r.arquivos]);
    }

    const total = lotes.reduce((n, [, l]) => n + l.length, 0);
    if (!total) return;
    if (!api || !chave) {
      console.warn(`Faltam NEXT_PUBLIC_SUPABASE_URL/SUPABASE_SECRET_KEY: ${total} arquivos ficaram no Storage.`);
      return;
    }
    for (const [bucket, caminhos] of lotes) {
      if (!caminhos.length) continue;
      const n = await apagarArquivos(api, chave, caminhos, bucket);
      console.log(`  arquivos apagados de "${bucket}": ${n} de ${caminhos.length}`);
    }
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
