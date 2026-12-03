import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Avatar } from "@/components/zelar/painel/avatar";
import { Busca } from "@/components/zelar/painel/busca";
import { PainelShell } from "@/components/zelar/painel/shell";
import { VoltarDoTopo } from "@/components/zelar/voltar";
import { perfilAtual } from "@/lib/empresa";

export default function GestorLayout({ children }: LayoutProps<"/gestor">) {
  return (
    <PainelShell
      topo={
        <header className="flex items-center gap-3 px-4 pt-4 md:px-6 md:pt-3 md:pb-4 print:hidden">
          {/* À esquerda, o voltar das telas de detalhe (lê a rota: dentro de Suspense). */}
          <Suspense>
            <VoltarDoTopo />
          </Suspense>
          {/* À direita, busca e quem está conectado, com a empresa. No celular a busca não
              cabe e o Sair fica no menu, então esse cartão sai. */}
          {/* No celular o cartão abaixo some: o nome da empresa continua à vista. */}
          <Suspense>
            <EmpresaNoCelular />
          </Suspense>
          <div className="vidro-cartao ml-auto hidden items-center gap-3 rounded-md border px-2.5 py-2 md:flex">
            <Busca />
            <Suspense fallback={<Avatar nome="" />}>
              <Gestor />
            </Suspense>
          </div>
        </header>
      }
    >
      <Suspense>
        <SoGestor>{children}</SoGestor>
      </Suspense>
    </PainelShell>
  );
}

/**
 * O conteúdo só aparece depois de conferir o papel (antes, a página começava a carregar junto
 * com o cabeçalho). Os dados continuam protegidos pelo RLS; cada ação confere de novo.
 */
async function SoGestor({ children }: { children: React.ReactNode }) {
  await connection();
  const perfil = await perfilAtual();
  if (!perfil) redirect("/login");
  if (perfil.papel === "super_admin") redirect("/admin/empresas");
  // Troca de senha pendente: o proxy só deixa abrir Minha senha, e o RLS ainda esconde a empresa.
  if (!perfil.trocarSenha && !perfil.empresa) redirect("/login?sem_acesso=1");
  return children;
}

async function EmpresaNoCelular() {
  await connection();
  const perfil = await perfilAtual();
  return <span className="ml-auto truncate text-sm font-medium text-foreground md:hidden">{perfil?.empresa}</span>;
}

async function Gestor() {
  await connection();
  const perfil = await perfilAtual();
  if (perfil?.papel === "super_admin") redirect("/admin/empresas");
  // Conta sem empresa ou empresa desativada: o RLS já esconde os dados; aqui ela entende o porquê.
  if (!perfil || (!perfil.trocarSenha && !perfil.empresa)) redirect("/login?sem_acesso=1");
  const email = perfil.email;
  return (
    <span className="flex items-center gap-2.5 border-l border-border pl-3" title={email}>
      <span className="hidden text-right leading-tight sm:block">
        <span className="block text-sm font-medium text-foreground">{perfil.empresa}</span>
        <span className="block max-w-40 truncate text-xs text-muted-foreground">{email}</span>
      </span>
      <Avatar nome={email} />
    </span>
  );
}
