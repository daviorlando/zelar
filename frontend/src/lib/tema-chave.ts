/**
 * Chave do tema no `localStorage`. Mora fora de `tema.ts` porque aquele é
 * módulo de cliente e o `layout.tsx` (servidor) precisa dela para montar o
 * script anti-lampejo.
 *
 * Valores: "claro", "escuro" ou ausente (= segue o sistema, Q-17).
 */
export const CHAVE_TEMA = "zelar.tema";
/** Chave de antes da troca de nome; o script anti-lampejo a muda para a nova. */
export const CHAVE_TEMA_ANTIGA = "zelo.tema";

/** Tema antes da primeira pintura: a escolha salva vence; sem ela, segue o sistema. */
export const SCRIPT_SEM_LAMPEJO = `try{var a=localStorage.getItem("${CHAVE_TEMA_ANTIGA}");if(a!==null){localStorage.setItem("${CHAVE_TEMA}",a);localStorage.removeItem("${CHAVE_TEMA_ANTIGA}")}var t=localStorage.getItem("${CHAVE_TEMA}");if(t==="claro"||(t!=="escuro"&&window.matchMedia("(prefers-color-scheme: light)").matches))document.documentElement.classList.add("light")}catch(e){}`;
