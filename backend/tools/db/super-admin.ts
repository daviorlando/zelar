// Dá o papel de super-admin a uma conta que já existe no Supabase Auth (crie antes no painel do Supabase).
// Uso: npm run db:super-admin -- --email=<email> [--unico]
// Super-admin cuida das empresas e não pertence a nenhuma; por isso não vira gestor de uma empresa.
// --unico: na mesma transação, tira o papel de todo outro super-admin. A conta dele continua no Auth,
// mas sem papel não entra no painel (o histórico não depende dela).
import { connect } from "./client";

async function main() {
  const email = process.argv.find((a) => a.startsWith("--email="))?.slice("--email=".length).trim().toLowerCase();
  const unico = process.argv.includes("--unico");
  if (!email) {
    console.error("Uso: npm run db:super-admin -- --email=<email> [--unico]");
    process.exit(1);
  }
  const db = await connect();
  try {
    const { rows } = await db.query("select id from auth.users where lower(email) = $1", [email]);
    if (!rows[0]) throw new Error(`Conta não encontrada: ${email}. Crie em Authentication → Users no Supabase.`);
    await db.query("begin");
    await db.query(
      `insert into public.app_user (user_id, company_id, role) values ($1, null, 'super_admin')
       on conflict (user_id) do update set company_id = null, role = 'super_admin'`,
      [rows[0].id],
    );
    let removidos: string[] = [];
    if (unico) {
      const r = await db.query(
        `delete from public.app_user a using auth.users u
         where a.user_id = u.id and a.role = 'super_admin' and a.user_id <> $1
         returning u.email`,
        [rows[0].id],
      );
      removidos = r.rows.map((x) => x.email as string);
    }
    await db.query("commit");
    console.log(`Super-admin: ${email}`);
    if (unico) console.log(removidos.length ? `Deixaram de ser super-admin: ${removidos.join(", ")}` : "Não havia outro super-admin.");
  } catch (err) {
    await db.query("rollback").catch(() => {});
    throw err;
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
