# Guia: como o Zelar funciona e como testar tudo sozinho

Este guia tem três partes:

1. **Como o Zelar funciona**: as peças e quem faz o quê.
2. **Teste completo, passo a passo**: do convite ao quadro, incluindo as travas de segurança, com um usuário de teste.
3. **Limpar depois do teste**: voltar a empresa ao estado em que estava.

Endereços de produção:

| O quê | Endereço |
| --- | --- |
| Painel | https://zelar-vert.vercel.app |
| Download do app | https://zelar-vert.vercel.app/baixar |
| Supabase (banco e contas) | https://supabase.com/dashboard/project/dhimklbptngnlayylswv |

---

## 1. Como o Zelar funciona

### As peças

```
 Super-admin ──► cria empresas e convida o primeiro gestor           (painel /admin)
      │
 Gestor ───────► cadastra setores, equipamentos, atividades,         (painel /gestor)
      │          funcionários; inicia os setores; liga os celulares
      │
 Celular ──────► baixa as tarefas da empresa                         (app Android)
      │
 Funcionário ──► entra com crachá ou PIN, responde cada atividade
      │          (funciona sem internet; envia quando a rede volta)
      ▼
 Quadro ───────► o gestor acompanha ao vivo, valida, devolve ou cancela
```

### Quem é quem

| Papel | Como entra | O que vê |
| --- | --- | --- |
| **Super-admin** | E-mail e senha no painel | Só a tela **Empresas**: cria empresa, convida gestor, envia link de nova senha, desativa empresa. Não vê dados de dentro das empresas. |
| **Gestor** | E-mail e senha no painel | Tudo da própria empresa, nada das outras. |
| **Funcionário** | Crachá (QR), foto ou PIN, no app | Só as ordens dos setores marcados no cadastro dele. Não tem e-mail nem senha. |
| **Celular** | Ligado uma vez pelo gestor (código ou e-mail e senha do gestor) | Fica preso àquela empresa até ser revogado. |

### O caminho de uma empresa nova

1. **Empresa:** o super-admin cria a empresa e convida o gestor. O gestor recebe o e-mail "Seu acesso ao Zelar".
2. **Senha:** o gestor abre o link e cria a senha. Antes disso, o painel só abre a tela **Minha senha**.
3. **Cadastro:** setores (letra A, B, C…), equipamentos com foto, atividades com frequência, e funcionários com foto, setores e PIN. Depois o gestor imprime os crachás.
4. **Implantação:** o gestor inicia cada setor com uma data. Nada gera ordem antes disso. Depois de iniciado, o sistema cria as ordens sozinho todo dia, até 60 dias à frente.
5. **Celular:** o gestor gera um código em **Celulares** (vale 15 minutos, uso único) e digita no app.
6. **No dia a dia:** o funcionário entra no app e escolhe a ordem. Confirma a máquina ("Estou aqui") e responde cada atividade:
   - **verde:** Tudo certo;
   - **amarelo:** Encontrei problema (com foto e áudio);
   - **azul:** Não consegui (vira impedimento para o gestor);
   - **cinza:** Não sei.
7. **Quadro:** as ordens andam sozinhas pelas colunas: *A fazer → Em execução → Aguardando validação → Concluída*, ou *Impedida*. O gestor abre a ordem, vê as respostas e valida, devolve ou cancela.

### Travas de segurança (o que deve acontecer)

| Situação | Comportamento esperado |
| --- | --- |
| Link de convite, "Esqueci a senha" ou "Enviar link de nova senha" | Só abre **Minha senha** até criar uma senha nova. Nenhuma outra tela, ação ou dado da empresa. |
| Link aberto num navegador já conectado em outra conta | A tela avisa "Este navegador está conectado como …" antes de continuar. |
| "Enviar link de nova senha" (super-admin) | O gestor sai de todos os aparelhos na hora e precisa criar senha nova. |
| Gestor gera senha temporária para um colega | No primeiro acesso, a pessoa é obrigada a trocar a senha. |
| Trocar a própria senha depois | O painel pede a **senha atual**. |
| Errar a senha muitas vezes | Depois de 10 tentativas em 15 minutos, aparece "Muitas tentativas". |
| Gestor desativado | Perde o acesso na hora. Os celulares que ele ligou com a própria senha param de funcionar. |
| Empresa desativada | Gestores e celulares perdem o acesso. Os dados ficam guardados. |
| Internet cai no meio de uma ação | Aparece "A conexão caiu no meio do caminho". **O que foi enviado pode já ter sido gravado: confira antes de repetir.** |

---

## 2. Teste completo, passo a passo

### Antes de começar: onde testar

O teste cria ordens, funcionário, código de celular e fotos, e a limpeza no fim apaga **tudo isso da empresa inteira**. Escolha:

- **Eco Gesso, enquanto ainda está vazia** (sem gestor e sem funcionários). Depois do teste, você zera a empresa de novo e ela volta exatamente como estava.
- **Uma empresa só de teste**, quando a Eco Gesso já tiver dados reais. Crie em **Empresas → Nova empresa** (por exemplo, "Empresa Teste") e faça o teste lá. Você vai precisar cadastrar um setor, um equipamento e uma atividade antes (passo 2.4). Nunca rode o zeramento na Eco Gesso depois que o gestor novo começar a usar.

### O que você precisa

- **Uma conta de e-mail que você lê.** Com Gmail, dá para criar quantos e-mails de teste quiser com o `+`: o que for enviado para `math.borges.258+teste@gmail.com` chega na caixa de `math.borges.258@gmail.com`.
- **Duas janelas do navegador:**
  - uma normal, logada como **super-admin**;
  - uma **anônima** (Ctrl+Shift+N), para o gestor de teste.

  Assim uma conta não derruba a outra.
- **Um celular Android** para a parte do app. Esta parte é opcional.

### 2.1 Convidar o gestor de teste (super-admin)

1. Na janela normal, entre em https://zelar-vert.vercel.app/login com a conta de super-admin.
2. Em **Empresas**, no cartão da empresa escolhida, clique em **Convidar gestor**.
3. Preencha:
   - **Nome:** Gestor Teste;
   - **E-mail:** `math.borges.258+teste@gmail.com`.

   Depois clique em **Enviar convite**.
4. ✅ **Confira:**
   - aparece "Convite enviado para …";
   - no cartão, o e-mail aparece com "· precisa criar a senha".

### 2.2 A trava antes da senha (o teste de segurança principal)

1. Abra o e-mail **"Seu acesso ao Zelar"** (se não estiver na caixa de entrada, olhe o spam). Copie o link do botão **Criar minha senha**.
2. Cole o link na **janela normal**, a do super-admin.
   - ✅ A página deve avisar: *"Este navegador está conectado como (seu e-mail de super-admin)…"*.
   - **Não clique em Continuar nessa janela.** Isso trocaria a conta do super-admin pela de teste.
3. Cole o mesmo link na **janela anônima** e clique em **Continuar**.
   - ✅ Abre **Minha senha**, sem o campo "Senha atual".
4. **Ainda sem criar a senha**, digite na barra de endereço da janela anônima, um de cada vez:
   ```
   https://zelar-vert.vercel.app/gestor/quadro
   https://zelar-vert.vercel.app/gestor/funcionarios
   https://zelar-vert.vercel.app/gestor/aparelhos
   https://zelar-vert.vercel.app/admin/empresas
   ```
   - ✅ Todos voltam para **Minha senha**. Se algum abrir outra tela, é falha de segurança: pare e investigue.
5. Crie a senha: pelo menos 8 caracteres, iguais nos dois campos. Clique em **Trocar senha**.
   - ✅ Abre o **Quadro** da empresa.
   - ✅ No canto superior direito aparecem o nome da empresa e o e-mail de teste.
6. ✅ **Confira o link usado:** cole de novo o mesmo link do e-mail e clique em **Continuar**. Deve aparecer *"Este link venceu ou já foi usado"*.

### 2.3 Funcionário com foto (gestor de teste, janela anônima)

1. Em **Funcionários → Novo funcionário**, preencha:
   - uma foto, de frente e com boa luz;
   - **Nome:** Funcionário Teste;
   - setor **A** marcado;
   - um PIN de 4 números (anote).

   Clique em **Salvar**.
2. ✅ **Confira:**
   - a tela do funcionário abre com "Salvo";
   - a foto aparece;
   - o crachá tem número.
3. Opcional: em **Funcionários**, marque o funcionário e clique em **Imprimir marcados**. ✅ O crachá sai com a foto, o nome, o QR code e o nome da empresa.

### 2.4 Iniciar um setor

Se for uma empresa de teste nova, cadastre antes:
- **Equipamentos → Setores → Novo setor** (letra A);
- **Equipamentos → Novo equipamento** (setor A, com foto);
- na tela do equipamento, **Nova atividade**, com frequência **Semanal**.

1. Em **Implantação**, o cartão do **Setor A** mostra a lista de pendências. Todas precisam estar ✓: equipamentos, atividades e **1 responsável ativo** (o funcionário do passo 2.3).
2. Clique em **Iniciar setor**. Deixe a data de hoje e confira a prévia: quantas ordens de cada frequência serão criadas e o primeiro vencimento. Clique em **Iniciar setor**.
3. ✅ **Confira:**
   - aparece "Setor A iniciado: N ordens criadas";
   - o cartão muda para **Iniciado**.
4. Em **Quadro**, clique em **Tudo em aberto**.
   - ✅ As ordens do setor A aparecem em **A fazer**.
   - "Hoje e atrasadas" pode estar vazio: a primeira ordem semanal vence alguns dias depois.

### 2.5 Ligar o celular

1. No celular, abra https://zelar-vert.vercel.app/baixar, baixe e instale o APK. O Android pode pedir para permitir a instalação pelo navegador.
2. No painel, em **Celulares → Ligar celular**, dê um nome (por exemplo, "Celular de teste") e clique em **Gerar código**.
   - ✅ Aparece um código de 8 letras, com o horário em que vence (15 minutos).
3. No app, toque em **Tenho um código** e digite o código.
   - ✅ O app fica ligado à empresa.
   - ✅ No painel, o celular aparece na lista e o código some de "Códigos esperando o celular".
4. Teste a trava: digite o **mesmo código** em outro celular, ou reinstale o app e tente de novo. ✅ Deve ser recusado (o código só vale uma vez).

### 2.6 Usar o app como funcionário

1. No app, entre com **Escolher pela foto** e o PIN do passo 2.3, ou leia o QR do crachá impresso.
2. ✅ A lista mostra só as ordens do setor A.
3. Abra uma ordem e toque em **Estou aqui**. Depois responda as atividades:
   - uma **verde** (Tudo certo);
   - uma **amarela** (Encontrei problema), com foto e áudio.
4. Teste sem internet: ligue o **modo avião**, responda mais uma atividade e desligue o modo avião.
   - ✅ A resposta vai sozinha quando a rede volta. Também vai ao reabrir o app, ou a cada 5 minutos.

### 2.7 Acompanhar no quadro

1. No painel, abra o **Quadro** (aba **Tudo em aberto**).
   - ✅ A ordem respondida anda de coluna sozinha. O selo **Ao vivo** fica aceso.
2. Clique no nome da ordem.
   - ✅ Aparecem cada resposta, a foto e o áudio do problema.
3. Quando a ordem estiver em **Aguardando validação**, teste **Validar** e **Devolver** (com um motivo).
   - ✅ O histórico registra quem fez e quando.

### 2.8 Outras travas de segurança

| Teste | Como fazer | ✅ Esperado |
| --- | --- | --- |
| **Link de nova senha** | Na janela do super-admin: **Empresas → Enviar link de nova senha** no gestor de teste. | Na janela anônima, a próxima tela aberta leva ao login ou ao aviso "não tem acesso" (a sessão caiu). Com o link do novo e-mail ("Criar nova senha do Zelar"), só **Minha senha** abre até criar outra senha. |
| **Senha atual obrigatória** | Logado como gestor de teste, abra **Minha senha** pelo menu e erre a "Senha atual". | "Senha atual incorreta." Com a senha certa, troca. |
| **Senha temporária** | Como gestor de teste: **Gestores → Novo gestor → Usar senha temporária** com `math.borges.258+teste2@gmail.com`. Entre com essa senha em outra janela anônima. | Só abre **Minha senha**. Tentar repetir a senha temporária dá "Escolha uma senha diferente da atual." |
| **Limite de tentativas** | Na tela de login, erre a senha do gestor de teste 11 vezes seguidas. | A partir da 11ª: "Muitas tentativas. Espere 15 minutos e tente de novo." |
| **Desativar gestor** | Como gestor de teste, em **Gestores**, desative o `+teste2`. | Ele não consegue mais entrar. Reativar devolve o acesso. |
| **Outra empresa não aparece** | Logado como gestor de teste, olhe **Funcionários**, **Equipamentos** e **Gestores**. | Só aparecem dados da própria empresa. |
| **Página que não existe** | Abra https://zelar-vert.vercel.app/qualquer-coisa | Tela "Página não encontrada" do Zelar. |

---

## 3. Limpar depois do teste

Faça nesta ordem: primeiro os dados, depois as contas.

### 3.1 Zerar os dados da empresa

No terminal, dentro do projeto:

```bash
cd ~/Documentos/Projetos/Zelo/backend

# Só conta, não apaga nada: confira os números
ZELAR_CONFIRMA_REMOTO=aws-0-us-east-2.pooler.supabase.com npm run db:zerar-operacao -- --empresa=<ID DA EMPRESA> --tudo

# Apaga de vez (não tem volta)
ZELAR_CONFIRMA_REMOTO=aws-0-us-east-2.pooler.supabase.com npm run db:zerar-operacao -- --empresa=<ID DA EMPRESA> --tudo --confirmar
```

- **ID da Eco Gesso:** `e0000000-0000-4000-8000-000000000001`.
- **ID de outra empresa:** no Supabase, **SQL Editor**, rode `select id, name from company;`.
- **Apaga:** ordens, respostas, fotos e áudios, funcionários, celulares, códigos e as fotos de funcionários e equipamentos. Os setores voltam a "não iniciado".
- **Fica:** a empresa, os gestores, os setores, os equipamentos e as atividades.

Antes de zerar a **Eco Gesso**, confira que ninguém de verdade já está usando. Depois que o gestor novo começar, faça os testes só numa empresa de teste.

### 3.2 Apagar as contas de teste

1. No Supabase: **Authentication → Users**.
2. Clique com o botão direito em `math.borges.258+teste@gmail.com` → **Delete user** → **Delete**. Faça o mesmo com o `+teste2`, se criou. A conta sai junto com o vínculo à empresa.
3. ✅ No painel, em **Empresas**, o cartão não mostra mais o gestor de teste.

### 3.3 Empresa de teste

Se você criou uma empresa só para o teste, desative em **Empresas → Desativar**. O painel não exclui empresas: os dados ficam guardados, mas ninguém entra mais.

---

## Se algo der errado

| Sintoma | Provável causa | O que fazer |
| --- | --- | --- |
| "A conexão caiu no meio do caminho" | A internet do computador oscilou. Neste computador, os containers do projeto sigagroia reiniciando em loop derrubam a conexão do Chrome. | Confira se a ação foi gravada (recarregue a tela) antes de repetir. Para parar os containers: `docker stop sigagroia_fastapi_app sigagroia_celery_beat sigagroia_stream_worker_audit sigagroia_stream_worker_alerts` |
| O e-mail não chega | Caiu no spam, ou o limite de e-mails por hora do Supabase acabou. | Olhe o spam. Espere alguns minutos e use **Enviar link de nova senha**. |
| "Este link venceu ou já foi usado" | O link é de uso único e vence. | Peça um novo (**Enviar link de nova senha** ou **Esqueci minha senha**). |
| "Muitas tentativas" | Mais de 10 tentativas em 15 minutos. | Espere 15 minutos. |
| O código do celular não funciona | Venceu (15 minutos) ou já foi usado. | Gere outro em **Celulares → Ligar celular**. |
| O quadro está vazio | O setor não foi iniciado, ou o filtro está em "Hoje e atrasadas". | Inicie o setor em **Implantação** e use **Tudo em aberto**. |
| "Esta conta não tem acesso a nenhuma empresa ativa" | A empresa foi desativada ou o gestor não tem empresa. | O super-admin reativa a empresa ou convida o gestor de novo. |
