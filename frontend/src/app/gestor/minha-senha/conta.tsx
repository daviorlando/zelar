import { connection } from "next/server";
import { perfilAtual } from "@/lib/empresa";
import { FormularioDeSenha } from "./formulario";

/** Decide no servidor se a troca é a obrigatória (sem senha atual) ou por vontade própria. */
export async function FormularioDaConta({ depois }: { depois?: string }) {
  await connection();
  const perfil = await perfilAtual();
  return <FormularioDeSenha depois={depois} pedirAtual={!perfil?.trocarSenha} />;
}
