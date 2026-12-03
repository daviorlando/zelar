import { Card } from "@/components/zelar/card";
import { PageHeader } from "@/components/zelar/misc";
import { Suspense } from "react";
import { FormularioDaConta } from "@/app/gestor/minha-senha/conta";

export const metadata = { title: "Minha senha" };

export default function MinhaSenhaDoAdminPage() {
  return (
    <>
      <PageHeader eyebrow="Conta" title="Minha senha">
        Escolha uma senha só sua.
      </PageHeader>
      <Card className="max-w-md">
        <Suspense>
          <FormularioDaConta depois="/admin/empresas" />
        </Suspense>
      </Card>
    </>
  );
}
