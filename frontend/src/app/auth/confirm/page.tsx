import { Suspense } from "react";
import { Logo } from "@/components/zelar/logo";
import { connection } from "next/server";
import { supabaseForUser } from "@/lib/supabase/server";
import { Confirmar } from "./confirmar";

export const metadata = { title: "Confirmar acesso" };

/** O link abre a conta de quem o recebeu: se o navegador já está em outra conta, ela sai. Avisar antes. */
async function ContaAberta() {
  // A sessão é lida a cada pedido (e confere a validade com o relógio): nada a pré-renderizar.
  await connection();
  const supabase = await supabaseForUser();
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims?.email as string | undefined;
  if (!email) return null;
  return (
    <p role="status" className="mb-4 rounded-sm border border-warning bg-warning-soft px-3 py-2 text-sm text-foreground">
      Este navegador está conectado como <strong className="break-all">{email}</strong>. Ao continuar, essa conta sai daqui e
      entra a conta do link. Se o link não é seu, feche esta página.
    </p>
  );
}

async function Formulario({ searchParams }: PageProps<"/auth/confirm">) {
  const { token_hash: token, type: tipo, code: codigo, error_code: erro } = await searchParams;
  if (typeof token === "string" && (tipo === "invite" || tipo === "recovery")) {
    return (
      <>
        <ContaAberta />
        <Confirmar token={token} tipo={tipo} />
      </>
    );
  }
  // Modelo de email padrão do Supabase: o link passa por ele e chega com um código, ou com o erro de link gasto.
  if (typeof codigo === "string") {
    return (
      <>
        <ContaAberta />
        <Confirmar codigo={codigo} />
      </>
    );
  }
  if (typeof erro === "string") {
    return <p className="text-sm text-destructive">Este link venceu ou já foi usado. Peça um novo em “Esqueci minha senha”.</p>;
  }
  return <p className="text-sm text-destructive">Link inválido. Peça um novo a quem convidou você ou use “Esqueci minha senha”.</p>;
}

/** O email traz o link; só o clique no botão usa o código. Antivírus de email abre links sozinho e consumiria o convite. */
export default function ConfirmarPage(props: PageProps<"/auth/confirm">) {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-16">
      <section className="vidro w-full max-w-sm rounded-lg border border-glass-border p-7 shadow-[var(--shadow-dialog)]">
        <Logo />
        <h1 className="mb-4 mt-6 font-[family-name:var(--font-display)] text-xl text-foreground">Criar sua senha</h1>
        <Suspense>
          <Formulario {...props} />
        </Suspense>
      </section>
    </main>
  );
}
