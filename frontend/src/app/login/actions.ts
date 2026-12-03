"use server";

import { redirect } from "next/navigation";
import { urlDoSite } from "@/lib/empresa";
import { erroDeEnvio } from "@/lib/envio";
import { MUITAS_TENTATIVAS_DE_LOGIN, reservarTentativa } from "@/lib/limite-login";
import { supabaseForUser } from "@/lib/supabase/server";

export type LoginState = { error?: string };
export type EstadoEsqueci = { enviado?: boolean; erro?: string; email?: string };

/** Só caminhos internos, depois de normalizar: "/gestor/..//site.com" não pode virar redirecionador para fora. */
function destinoInterno(voltar: string): string {
  const base = "http://zelar.invalido";
  try {
    const url = new URL(voltar, base);
    if (url.origin === base && /^\/gestor(\/|$)/.test(url.pathname)) return url.pathname + url.search;
  } catch {
    // Endereço malformado: vai para o quadro.
  }
  return "/gestor/quadro";
}

export async function login(_: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "");
  const liberar = await reservarTentativa("login", email);
  if (!liberar) return { error: MUITAS_TENTATIVAS_DE_LOGIN };
  const supabase = await supabaseForUser();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: String(formData.get("password") ?? "") });
  if (error) return { error: error.status === 429 ? MUITAS_TENTATIVAS_DE_LOGIN : "E-mail ou senha incorretos." };
  // Só as falhas contam para o limite.
  await liberar();
  const { data: perfil } = await supabase.from("app_user").select("role").eq("user_id", data.user.id).maybeSingle();
  if (perfil?.role === "super_admin") redirect("/admin/empresas");
  redirect(destinoInterno(String(formData.get("voltar") ?? "")));
}

/**
 * Email sem conta recebe a mesma resposta de sucesso: a tela não revela quem tem conta.
 * Recusa de envio aparece, senão a pessoa espera um email que nunca chega.
 */
export async function pedirNovaSenha(_: EstadoEsqueci, form: FormData): Promise<EstadoEsqueci> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (email) {
    // Cada pedido conta (dá certo ou não): evita encher a caixa de alguém de e-mails.
    if (!(await reservarTentativa("esqueci", email))) return { erro: MUITAS_TENTATIVAS_DE_LOGIN, email };
    const supabase = await supabaseForUser();
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: urlDoSite("/auth/confirm") });
    if (error) return { erro: erroDeEnvio(error), email };
  }
  return { enviado: true };
}

export async function logout() {
  const supabase = await supabaseForUser();
  await supabase.auth.signOut();
  redirect("/login");
}
