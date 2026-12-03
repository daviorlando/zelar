import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { chaveDoIp } from "@/lib/ip";
import { supabaseAdmin } from "@/lib/supabase/server";

/** Tentativas por IP + e-mail em 15 minutos (o mesmo número da ativação de celular). */
const LIMITE = 10;

export const MUITAS_TENTATIVAS_DE_LOGIN = "Muitas tentativas. Espere 15 minutos e tente de novo.";

/**
 * Login, "esqueci a senha" e a conferência da senha atual rodam no servidor: o limite do Supabase veria só o IP da Vercel,
 * igual para todo mundo. Aqui a chave é o IP de quem pediu + o e-mail, guardada como HMAC.
 * Devolve null se passou do limite; senão, uma função que apaga a tentativa (para só as falhas contarem).
 */
export async function reservarTentativa(tipo: "login" | "esqueci" | "senha-atual", email: string): Promise<(() => Promise<void>) | null> {
  const cabecalhos = await headers();
  const ip = cabecalhos.get("x-forwarded-for")?.split(",")[0]?.trim() || cabecalhos.get("x-real-ip")?.trim() || "desconhecido";
  const chave = createHmac("sha256", process.env.SUPABASE_SECRET_KEY!)
    .update(`${tipo}|${chaveDoIp(ip)}|${email.trim().toLowerCase()}`)
    .digest("hex");
  const admin = supabaseAdmin();
  const { data, error } = await admin.rpc("reservar_tentativa_de_login", { chave }).single<{ id: number; tentativas: number }>();
  // Banco fora do ar: não trava o login por isso (o Supabase ainda limita do lado dele).
  if (error || !data) return async () => {};
  const liberar = async () => {
    await admin.from("login_attempt").delete().eq("id", data.id);
  };
  if (data.tentativas > LIMITE) {
    await liberar();
    return null;
  }
  return liberar;
}
