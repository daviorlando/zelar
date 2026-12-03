import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Locator, type Page } from "@playwright/test";

/*
 * Prints do README (docs/img/painel-*.jpg), numa empresa de exemplo só com dados inventados.
 * Fica fora da suíte normal: só roda com ZELAR_PRINTS=1.
 *   set -a; . ./.env.test; set +a; ZELAR_PRINTS=1 npx playwright test e2e/prints.spec.ts
 * Precisa do Supabase local recém-zerado (npx supabase db reset: seed com superadmin@teste.local)
 * e do painel em 127.0.0.1:3000.
 */
test.skip(!process.env.ZELAR_PRINTS, "só gera prints com ZELAR_PRINTS=1");

const SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SEGREDO = process.env.SUPABASE_SECRET_KEY ?? "";
const BANCO = process.env.SUPABASE_DB_URL ?? "";
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000";
const SENHA = "senha-de-teste-123";
const PASTA = path.resolve(__dirname, "../../docs/img");

const executar = (comando: string) =>
  execFileSync("psql", [BANCO, "-v", "ON_ERROR_STOP=1", "-At", "-c", comando], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const adm = createClient(SUPABASE, SEGREDO, { auth: { persistSession: false, autoRefreshToken: false } });

async function abrir(botao: Locator, alvo: Locator) {
  await expect(async () => {
    await botao.click({ timeout: 2000 });
    await expect(alvo).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
}
const dialogo = (page: Page, texto: string | RegExp) => page.getByRole("dialog").filter({ hasText: texto }).last();
const aviso = (page: Page, texto: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: texto }).first();

/** Espera a página assentar (fontes, imagens, animação do diálogo) e grava o print. */
async function print(page: Page, nome: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(PASTA, `painel-${nome}.jpg`), type: "jpeg", quality: 85 });
}

/** Retrato inventado: só as iniciais sobre uma cor. */
async function avatar(page: Page, iniciais: string, cor: string) {
  const base64 = await page.evaluate(
    ({ iniciais, cor }) => {
      const tela = document.createElement("canvas");
      tela.width = tela.height = 480;
      const c = tela.getContext("2d")!;
      c.fillStyle = cor;
      c.fillRect(0, 0, 480, 480);
      c.fillStyle = "#fff";
      c.font = "bold 200px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(iniciais, 240, 250);
      return tela.toDataURL("image/png").split(",")[1];
    },
    { iniciais, cor },
  );
  return { name: `${iniciais}.png`, mimeType: "image/png", buffer: Buffer.from(base64, "base64") };
}

async function entrar(page: Page, email: string, destino: RegExp) {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(SENHA);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(destino);
}

test("prints do README", async ({ browser }) => {
  test.setTimeout(10 * 60 * 1000);
  mkdirSync(PASTA, { recursive: true });
  executar("delete from activation_attempt");

  // Empresa de exemplo nova a cada execução, com um gestor já confirmado.
  const empresa = "Metalúrgica Exemplo";
  const email = "gestora@metalurgica.exemplo";
  expect(executar(`select count(*) from company where name = '${empresa}'`), "rode depois de npx supabase db reset").toBe("0");
  const empresaId = executar(`insert into company (name) values ('${empresa}') returning id`).split("\n")[0];
  const criado = await adm.auth.admin.createUser({ email, password: SENHA, email_confirm: true, user_metadata: { nome: "Gestora Exemplo" } });
  expect(criado.error).toBeNull();
  executar(`insert into app_user (user_id, company_id, role) values ('${criado.data.user!.id}', '${empresaId}', 'manager')`);

  const contexto = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL: SITE, locale: "pt-BR", colorScheme: "light" });
  const page = await contexto.newPage();

  // 1. Super-admin: empresas.
  await page.goto("/login");
  await entrar(page, "superadmin@teste.local", /\/admin\/empresas/);
  await print(page, "02-empresas");
  const novaEmpresa = dialogo(page, "Nova empresa");
  await abrir(page.getByRole("button", { name: "Nova empresa" }), novaEmpresa);
  await novaEmpresa.locator("#nova-empresa").fill("Cerâmica Modelo");
  await novaEmpresa.locator("#convite-nome").fill("Paulo Responsável");
  await novaEmpresa.locator("#convite-email").fill("paulo@ceramica.exemplo");
  await print(page, "03-nova-empresa");
  await contexto.clearCookies();

  // 2. Gestor: entra e cadastra.
  await entrar(page, email, /\/gestor\/quadro/);

  await page.goto("/gestor/gestores");
  const novoGestor = dialogo(page, "Novo gestor");
  await abrir(page.getByRole("button", { name: "Novo gestor" }), novoGestor);
  await novoGestor.locator("#gestor-nome").fill("Marcos Supervisor");
  await novoGestor.locator("#gestor-email").fill("marcos@metalurgica.exemplo");
  await print(page, "05-novo-gestor");
  await novoGestor.getByRole("button", { name: "Voltar" }).click();

  await page.goto("/gestor/equipamentos/setores");
  for (const [codigo, nome] of [["A", "Britagem"], ["B", "Moagem"]]) {
    const d = dialogo(page, "Novo setor");
    await abrir(page.getByRole("button", { name: "Novo setor" }), d);
    await d.locator("#setor-codigo").fill(codigo);
    await d.locator("#setor-nome").fill(nome);
    if (codigo === "B") await print(page, "06-novo-setor");
    await d.getByRole("button", { name: "Salvar" }).click();
    await expect(aviso(page, `Setor ${codigo} criado.`)).toBeVisible();
  }
  await page.reload();
  await print(page, "07-setores");

  const equipamentos = [
    { setor: "A", codigo: "BRT", nome: "Britador de mandíbula", atividades: [["weekly", "Correia", "Verificar tensão e desgaste da correia"], ["monthly", "Lubrificar", "Lubrificar os mancais com graxa"]] },
    { setor: "A", codigo: "EST", nome: "Esteira transportadora", atividades: [["weekly", "Roletes", "Conferir se os roletes giram sem ruído"]] },
    { setor: "B", codigo: "MOI", nome: "Moinho de martelos", atividades: [["weekly", "Martelos", "Inspecionar desgaste dos martelos"]] },
  ];
  let primeiro = "";
  for (const [i, eq] of equipamentos.entries()) {
    await page.goto("/gestor/equipamentos");
    const d = dialogo(page, "Novo equipamento");
    await abrir(page.getByRole("button", { name: "Novo equipamento" }), d);
    await d.locator("#eq-setor").selectOption(eq.setor);
    await d.locator("#eq-codigo").fill(eq.codigo);
    await d.locator("#eq-nome").fill(eq.nome);
    if (i === 0) await print(page, "08-novo-equipamento");
    await d.getByRole("button", { name: "Salvar" }).click();
    await page.waitForURL(/\/gestor\/equipamentos\/[0-9a-f-]{36}$/);
    if (i === 0) primeiro = page.url();
    for (const [j, [frequencia, resumo, texto]] of eq.atividades.entries()) {
      const a = dialogo(page, "Nova atividade");
      await abrir(page.getByRole("button", { name: "Nova atividade" }), a);
      await a.locator("#at-freq").selectOption(frequencia);
      await a.locator("#at-resumo").fill(resumo);
      await a.locator("#at-texto").fill(texto);
      if (i === 0 && j === 0) await print(page, "10-nova-atividade");
      await a.getByRole("button", { name: "Salvar" }).click();
      await expect(a).toBeHidden();
    }
  }
  await page.goto(primeiro);
  await print(page, "09-equipamento");
  await page.goto("/gestor/equipamentos");
  await print(page, "11-equipamentos");

  const pessoas = [
    { nome: "Ana Souza", iniciais: "AS", cor: "#2563eb", setores: ["A"], pin: "1234" },
    { nome: "Bruno Lima", iniciais: "BL", cor: "#059669", setores: ["A", "B"], pin: "5678" },
    { nome: "Carla Dias", iniciais: "CD", cor: "#c2410c", setores: ["B"], pin: "2468" },
  ];
  for (const [i, p] of pessoas.entries()) {
    await page.goto("/gestor/funcionarios/novo");
    await page.locator("#nome").fill(p.nome);
    for (const s of p.setores) await page.getByRole("checkbox", { name: new RegExp(`Setor ${s}`) }).click();
    await page.locator("#pin").fill(p.pin);
    await page.locator('input[name="photo"]').setInputFiles(await avatar(page, p.iniciais, p.cor));
    await expect(page.getByRole("img", { name: "Foto do funcionário" })).toBeVisible();
    if (i === 0) await print(page, "12-novo-funcionario");
    await page.getByRole("button", { name: "Salvar" }).click();
    await page.waitForURL(/\/gestor\/funcionarios\/[0-9a-f-]{36}\?salvo=1/);
  }
  await page.goto("/gestor/funcionarios");
  await print(page, "13-funcionarios");
  const ids = executar(`select string_agg(id::text, ',' order by name) from worker where company_id = '${empresaId}'`);
  await page.goto(`/gestor/funcionarios/imprimir?ids=${ids}`);
  await print(page, "14-crachas");

  await page.goto("/gestor/implantacao");
  await print(page, "15-implantacao");
  const iniciar = dialogo(page, "Iniciar o setor A");
  await abrir(page.getByRole("button", { name: "Iniciar setor" }).first(), iniciar);
  await print(page, "16-iniciar-setor");
  await iniciar.getByRole("button", { name: "Iniciar setor" }).click();
  await expect(aviso(page, /Setor A iniciado/)).toBeVisible({ timeout: 20_000 });
  const iniciarB = dialogo(page, "Iniciar o setor B");
  await abrir(page.getByRole("button", { name: "Iniciar setor" }).first(), iniciarB);
  await iniciarB.getByRole("button", { name: "Iniciar setor" }).click();
  await expect(aviso(page, /Setor B iniciado/)).toBeVisible({ timeout: 20_000 });

  await page.goto("/gestor/aparelhos");
  const ligar = dialogo(page, "Ligar celular");
  await abrir(page.getByRole("button", { name: "Ligar celular" }), ligar);
  await ligar.locator("#aparelho-nome").fill("Celular da britagem");
  await ligar.getByRole("button", { name: "Gerar código" }).click();
  await expect(dialogo(page, "Código do celular").locator("p.select-all")).toBeVisible();
  await print(page, "17-codigo-celular");
  await page.getByRole("button", { name: "Pronto" }).click();
  await page.reload();
  await print(page, "18-celulares");

  // Um dia de trabalho inventado, como se viesse dos celulares: o quadro mostra cada situação.
  const item = (tag: string) =>
    executar(
      `select i.id from work_order_item i join work_order o on o.id = i.work_order_id join equipment e on e.id = o.equipment_id
       where o.company_id = '${empresaId}' and e.tag = '${tag}' and o.frequency = 'weekly' order by o.period_start limit 1`,
    );
  const ordem = (tag: string) =>
    executar(`select o.id from work_order o join equipment e on e.id = o.equipment_id where o.company_id = '${empresaId}' and e.tag = '${tag}' and o.frequency = 'weekly' order by o.period_start limit 1`);
  const quem = (nome: string) => executar(`select id from worker where company_id = '${empresaId}' and name = '${nome}'`);
  const enviar = (worker: string, ops: object[]) => executar(`select count(*) from public.sincronizar('${worker}', '${JSON.stringify(ops)}'::jsonb)`);
  const agora = new Date().toISOString();
  const op = () => `p${Date.now()}${Math.random().toString(36).slice(2, 10)}`;
  enviar(quem("Ana Souza"), [
    { opId: op(), type: "answer", itemId: item("A - EST"), result: "ok", deviceTime: agora },
    { opId: op(), type: "finish", orderId: ordem("A - EST"), deviceTime: agora },
  ]);
  enviar(quem("Bruno Lima"), [{ opId: op(), type: "answer", itemId: item("A - BRT"), result: "problem", reason: "Correia com trinca", deviceTime: agora }]);
  enviar(quem("Carla Dias"), [{ opId: op(), type: "answer", itemId: item("B - MOI"), result: "blocked", reason: "Máquina em uso", deviceTime: agora }]);

  await page.goto("/gestor/quadro?periodo=tudo");
  await print(page, "19-quadro");

  await page.goto("/baixar");
  await print(page, "20-baixar");

  // Para os prints do app: id da empresa de exemplo.
  console.log(`EMPRESA_EXEMPLO=${empresaId}`);
  await contexto.close();
});
