import Link from "next/link";
import { button } from "@/components/zelar/button";
import { CartaoDeAviso } from "@/components/zelar/tela-de-erro";

export const metadata = { title: "Página não encontrada" };

export default function NaoEncontrada() {
  return (
    <CartaoDeAviso
      tipo="perdido"
      titulo="Página não encontrada"
      acoes={
        <Link href="/" className={button({ variant: "primary" })}>
          Ir para o início
        </Link>
      }
    >
      <p>O endereço pode estar errado, ou o que estava aqui foi removido.</p>
    </CartaoDeAviso>
  );
}
