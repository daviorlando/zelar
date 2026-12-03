"use server";

import { randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { MUITAS_TENTATIVAS_DE_LOGIN, reservarTentativa } from "@/lib/limite-login";
import { revalidatePath } from "next/cache";
import { convidarGestor, criarGestorComSenha, emailValido } from "@/lib/convite";
import { exigirGestor } from "@/lib/empresa";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase/server";

export type Resultado = { erro?: string; senha?: string; ok?: string };

/** Fácil de ditar ou digitar: sem letras e números que se confundem. */
function senhaTemporaria(): string {
  const letras = "abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRSTUVWXYZ2345679";
  return Array.from({ length: 12 }, () => letras[randomInt(letras.length)]).join("");
}

const NUNCA = "876000h"; // 100 anos: o Supabase não tem "desativado", só bloqueio com prazo.

/** Senha nova ou conta desativada: quem estava conectado com a anterior sai de todos os aparelhos. */
async function encerrarSessoes(id: string): Promise<string | null> {
  const { error } = await supabaseAdmin().rpc("encerrar_sessoes", { conta: id });
  return error?.message ?? null;
}

/** Alterar contas usa a chave secreta, que ignora o RLS: o alvo precisa ser da mesma empresa. */
async function colegaDaEmpresa(id: string): Promise<{ eu: string } | { erro: string }> {
  const gestor = await exigirGestor();
  if (!gestor) return { erro: "Entre no painel de novo." };
  const { data } = await supabaseAdmin().from("app_user").select("user_id").eq("user_id", id).eq("company_id", gestor.empresaId).maybeSingle();
  if (!data) return { erro: "Gestor não encontrado." };
  return { eu: gestor.id };
}

export async function criarGestor(form: FormData): Promise<Resultado> {
  const gestor = await exigirGestor();
  if (!gestor) return { erro: "Entre no painel de novo." };
  const nome = String(form.get("nome") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!nome) return { erro: "Informe o nome." };
  if (!emailValido(email)) return { erro: "Informe um e-mail válido." };

  const senha = form.get("modo") === "senha" ? senhaTemporaria() : undefined;
  const { erro } = senha
    ? await criarGestorComSenha(gestor.empresaId, nome, email, senha)
    : await convidarGestor(gestor.empresaId, nome, email);
  if (erro) return { erro };
  revalidatePath("/gestor/gestores");
  return senha ? { senha } : { ok: `Convite enviado para ${email}.` };
}

export async function redefinirSenha(id: string): Promise<Resultado> {
  const colega = await colegaDaEmpresa(id);
  if ("erro" in colega) return colega;
  if (id === colega.eu) return { erro: "Para a sua própria senha, use Trocar minha senha." };
  const senha = senhaTemporaria();
  const { error } = await supabaseAdmin().auth.admin.updateUserById(id, { password: senha, app_metadata: { trocar_senha: true } });
  if (error) return { erro: error.message };
  const falha = await encerrarSessoes(id);
  if (falha) return { erro: `Senha trocada, mas as sessões abertas continuam: ${falha}` };
  return { senha };
}

export async function definirAtivo(id: string, ativo: boolean): Promise<Resultado> {
  const colega = await colegaDaEmpresa(id);
  if ("erro" in colega) return colega;
  if (id === colega.eu) return { erro: "Você não pode desativar a própria conta." };
  const admin = supabaseAdmin();
  const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: ativo ? "none" : NUNCA });
  if (error) return { erro: error.message };
  if (!ativo) {
    const sessoes = await encerrarSessoes(id);
    if (sessoes) return { erro: `Gestor desativado, mas as sessões abertas continuam: ${sessoes}` };
    // O que ele liberou sai junto: códigos ainda não usados e celulares ligados com a senha dele.
    // Ligados por código ficam: são celulares da fábrica, usados por todos.
    const agora = new Date().toISOString();
    const codigos = await admin.from("device_activation").update({ expires_at: agora }).eq("created_by", id).is("used_at", null).gt("expires_at", agora);
    const celulares = await admin.from("device").update({ revoked_at: agora }).eq("created_by", id).eq("via", "senha").is("revoked_at", null);
    const falha = codigos.error ?? celulares.error;
    if (falha) return { erro: `Gestor desativado, mas os celulares dele continuam ligados: ${falha.message}` };
  }
  revalidatePath("/gestor/gestores");
  revalidatePath("/gestor/aparelhos");
  return { ok: ativo ? "Gestor reativado." : "Gestor desativado." };
}

/**
 * A pessoa escolhe a própria senha e o aviso de troca pendente sai da sessão. Fora da troca
 * obrigatória, pede a senha atual: um navegador esquecido aberto não basta para tomar a conta.
 */
export async function trocarMinhaSenha(_: Resultado, form: FormData): Promise<Resultado> {
  const senha = String(form.get("senha") ?? "");
  if (senha.length < 8) return { erro: "A senha precisa ter pelo menos 8 caracteres." };
  if (senha !== String(form.get("confirmacao") ?? "")) return { erro: "As duas senhas não são iguais." };

  const supabase = await supabaseForUser();
  const { data: sessao } = await supabase.auth.getClaims();
  const id = sessao?.claims?.sub as string | undefined;
  const email = sessao?.claims?.email as string | undefined;
  if (!id || !email) return { erro: "Entre no painel de novo." };
  const obrigatoria = (sessao?.claims?.app_metadata as { trocar_senha?: boolean } | undefined)?.trocar_senha === true;

  if (!obrigatoria) {
    const atual = String(form.get("atual") ?? "");
    if (!atual) return { erro: "Informe a senha atual." };
    if (atual === senha) return { erro: "Escolha uma senha diferente da atual." };
    const liberar = await reservarTentativa("senha-atual", email);
    if (!liberar) return { erro: MUITAS_TENTATIVAS_DE_LOGIN };
    // Cliente descartável: conferir a senha não mexe na sessão deste navegador.
    const conferir = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await conferir.auth.signInWithPassword({ email, password: atual });
    if (error) return { erro: error.status === 429 ? MUITAS_TENTATIVAS_DE_LOGIN : "Senha atual incorreta." };
    await liberar();
    // Só a sessão da conferência; "global" (o padrão) derrubaria também a deste navegador.
    await conferir.auth.signOut({ scope: "local" });
  }

  // Pela sessão da pessoa (o Supabase recusa repetir a senha temporária). Com "secure password
  // change" ligado, sessão com mais de 24 h pede reautenticação: a senha atual já foi conferida
  // acima, ou a troca é a obrigatória, então o servidor troca direto.
  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error?.code === "reauthentication_needed") {
    const direto = await supabaseAdmin().auth.admin.updateUserById(id, { password: senha });
    if (direto.error) return { erro: `Não foi possível trocar: ${direto.error.message}` };
  } else if (error) {
    return { erro: error.code === "same_password" ? "Escolha uma senha diferente da atual." : `Não foi possível trocar: ${error.message}` };
  }
  // O aviso fica onde só o servidor escreve (app_metadata): a pessoa não consegue apagá-lo sem trocar a senha.
  const { error: erroDoAviso } = await supabaseAdmin().auth.admin.updateUserById(id, { app_metadata: { trocar_senha: false } });
  if (erroDoAviso) return { erro: `Senha trocada, mas o aviso continua: ${erroDoAviso.message}` };
  // O token guarda os dados da conta: sem renovar, o painel continuaria pedindo a troca.
  await supabase.auth.refreshSession();
  // Outros aparelhos com a senha antiga (ou com o link) saem; este continua.
  await supabase.auth.signOut({ scope: "others" });
  return { ok: "Senha trocada." };
}
