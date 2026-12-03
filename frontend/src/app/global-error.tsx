"use client";

import "./globals.css";
import { TelaDeErro } from "@/components/zelar/tela-de-erro";
import { SCRIPT_SEM_LAMPEJO } from "@/lib/tema-chave";

/** Quando o próprio layout falha: substitui o documento inteiro, então traz html, body, estilos e tema. */
export default function ErroGeral({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <title>Zelar</title>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_SEM_LAMPEJO }} />
      </head>
      <body className="min-h-dvh antialiased">
        <TelaDeErro error={error} retry={retry} />
      </body>
    </html>
  );
}
