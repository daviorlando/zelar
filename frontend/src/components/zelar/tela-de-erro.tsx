"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { Button, button } from "@/components/zelar/button";
import { Logo } from "@/components/zelar/logo";

/** "Failed to fetch", "NetworkError…", "Load failed" (Safari): a resposta não chegou. */
export function ehFalhaDeConexao(erro: unknown): boolean {
  const mensagem = erro instanceof Error ? erro.message : String(erro ?? "");
  return /failed to fetch|networkerror|network request failed|load failed|err_network/i.test(mensagem);
}

function assinarRede(avisar: () => void) {
  window.addEventListener("online", avisar);
  window.addEventListener("offline", avisar);
  return () => {
    window.removeEventListener("online", avisar);
    window.removeEventListener("offline", avisar);
  };
}

function Icone({ tipo }: { tipo: "conexao" | "erro" | "perdido" }) {
  const comum = "size-6";
  return (
    <span
      aria-hidden
      className={
        "mb-5 inline-flex size-12 items-center justify-center rounded-full border " +
        (tipo === "perdido" ? "border-border bg-card text-muted-foreground" : "border-warning bg-warning-soft text-warning")
      }
    >
      {tipo === "conexao" ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={comum}>
          <path d="M2 8.8a15 15 0 0 1 4.2-2.7M22 8.8A15 15 0 0 0 12 5c-.7 0-1.4 0-2 .1" />
          <path d="M5 12.5a10 10 0 0 1 3.4-2M19 12.5a10 10 0 0 0-3.1-1.9" />
          <path d="M8.5 16.1a5 5 0 0 1 7 0" />
          <path d="M12 20h.01" />
          <path d="m3 3 18 18" />
        </svg>
      ) : tipo === "erro" ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={comum}>
          <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9v4" />
          <path d="M12 17h.01" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={comum}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
          <path d="M11 8v3" />
          <path d="M11 14h.01" />
        </svg>
      )}
    </span>
  );
}

/** Cartão de vidro central, no mesmo desenho da tela de login. */
export function CartaoDeAviso({
  tipo,
  titulo,
  children,
  acoes,
  rodape,
}: {
  tipo: "conexao" | "erro" | "perdido";
  titulo: string;
  children: ReactNode;
  acoes: ReactNode;
  rodape?: ReactNode;
}) {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-16">
      <section
        aria-labelledby="titulo-aviso"
        className="vidro w-full max-w-md rounded-lg border border-glass-border p-7 shadow-[var(--shadow-dialog)]"
      >
        <Logo />
        <div className="mt-7">
          <Icone tipo={tipo} />
          <h1 id="titulo-aviso" className="font-[family-name:var(--font-display)] text-xl text-foreground">
            {titulo}
          </h1>
          <div className="mt-2 space-y-2 text-sm text-muted-foreground">{children}</div>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">{acoes}</div>
        {rodape && <p className="mt-5 text-xs text-muted-foreground">{rodape}</p>}
      </section>
    </main>
  );
}

/** Erro inesperado numa tela: diz o que provavelmente houve e como seguir, sem jargão. */
export function TelaDeErro({ error, retry }: { error: unknown; retry: () => void }) {
  // No servidor não há navigator: lá conta como conectado.
  const conectado = useSyncExternalStore(assinarRede, () => navigator.onLine, () => true);
  const conexao = !conectado || ehFalhaDeConexao(error);
  useEffect(() => console.error(error), [error]);
  const codigo = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";

  const tentarDeNovo = (
    <Button variant="primary" onClick={() => (conexao ? window.location.reload() : retry())}>
      Tentar de novo
    </Button>
  );
  const inicio = (
    <Link href="/" className={button({ variant: "default" })}>
      Ir para o início
    </Link>
  );

  if (conexao) {
    return (
      <CartaoDeAviso tipo="conexao" titulo="A conexão caiu no meio do caminho" acoes={<>{tentarDeNovo}{inicio}</>}>
        <p>A internet oscilou e a resposta não chegou até aqui.</p>
        <p>
          <strong className="font-medium text-foreground">O que você enviou pode já ter sido gravado.</strong> Confira na
          tela antes de repetir, para não salvar duas vezes.
        </p>
      </CartaoDeAviso>
    );
  }
  return (
    <CartaoDeAviso
      tipo="erro"
      titulo="Algo não saiu como esperado"
      acoes={<>{tentarDeNovo}{inicio}</>}
      rodape={codigo ? `Se o problema continuar, passe este código ao administrador: ${codigo}` : undefined}
    >
      <p>Esta tela não conseguiu carregar agora. Tente de novo em alguns segundos.</p>
      <p>Se você estava salvando algo, confira se foi gravado antes de repetir.</p>
    </CartaoDeAviso>
  );
}
