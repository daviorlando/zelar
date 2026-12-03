<p align="center">
  <img src="docs/img/zelar-banner.png" alt="Zelar: manutenção preventiva do cronograma ao campo, com o painel do gestor e o app de campo" width="100%">
</p>

<p align="center">
  <a href="https://github.com/mathborges258/zelar/releases/latest"><img src="https://img.shields.io/github/v/release/mathborges258/zelar?label=app%20Android&color=2f5bd8&style=flat-square" alt="Última versão do app"></a>
  <a href="https://github.com/mathborges258/zelar/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/mathborges258/zelar/ci.yml?branch=main&label=testes&style=flat-square" alt="Testes"></a>
  <img src="https://img.shields.io/badge/painel-Next.js-0b1736?style=flat-square" alt="Next.js">
  <img src="https://img.shields.io/badge/app-Flutter-0b1736?style=flat-square" alt="Flutter">
  <img src="https://img.shields.io/badge/dados-Supabase-0b1736?style=flat-square" alt="Supabase">
</p>

<p align="center">
  <a href="https://zelar-vert.vercel.app/baixar"><b>Baixar o app</b></a> ·
  <a href="https://zelar-vert.vercel.app/login"><b>Abrir o painel</b></a> ·
  <a href="docs/implantar.md"><b>Implantar</b></a> ·
  <a href="#cadastros-passo-a-passo"><b>Cadastros, passo a passo</b></a>
</p>

**Zelar** é um sistema de manutenção preventiva para equipes de campo, em duas partes:

| Parte | O que faz |
| --- | --- |
| 📱 **App de campo** | Funciona sem internet e pode ser usado por quem não lê: figuras, áudios, botões grandes e PIN numérico. Cada funcionário entra pelo crachá e vê só as tarefas do próprio setor. |
| 🖥️ **Painel do gestor** | Cadastra equipes, equipamentos e atividades, gera as ordens pela frequência de cada uma e mostra ao vivo o que foi feito, o que travou e o que espera validação. |

## Baixar o app

- **Pelo celular:** abra https://zelar-vert.vercel.app/baixar e toque em baixar.
- **Direto do GitHub:** https://github.com/mathborges258/zelar/releases/latest (`zelar-<versão>-arm64.apk` serve para quase todos os aparelhos atuais; `arm32` para os antigos; `SHA256SUMS.txt` confere o arquivo).

Android 10 ou mais novo. Na primeira abertura, o gestor gera um código em **Celulares** no painel (vale 15 minutos, uso único) e a pessoa o digita no app.

## Pastas

| Pasta | Conteúdo | Stack |
| --- | --- | --- |
| `frontend/` | Painel do gestor e API (`/api/*`); Root Directory na Vercel | Next.js + TypeScript |
| `backend/` | Migrações do Supabase, importador da planilha, ferramentas de banco | Supabase, TypeScript |
| `mobile/` | Aplicativo de campo | Flutter (Android) |
| `docs/` | [Guia de implantação](docs/implantar.md) e roteiro do teste de uso | Markdown |
| `exemplos/ecogesso/` | Eco Gesso, o primeiro cliente, como exemplo completo e planilha-modelo | Markdown, XLSX |

## Colocar para rodar

Para usar a sua própria instância (Supabase, Vercel, e-mail, celulares), siga [docs/implantar.md](docs/implantar.md).
Para ver como uma empresa real foi implantada, veja [exemplos/ecogesso/](exemplos/ecogesso/README.md).
Para entender o fluxo e testar tudo sozinho em produção (com usuário de teste e limpeza no fim), veja [docs/guia-de-teste.md](docs/guia-de-teste.md).

## Desenvolvimento local

Precisa de Node 20+, Docker (para o Supabase local) e Flutter.

```bash
cd backend
npm install
npx supabase start
npx supabase db reset        # aplica as migrações e o seed.sql (empresa de demonstração)

cd ../frontend
npm install
cp .env.example .env.local   # chaves que o `supabase start` mostrou; vale por cima do .env
npm run dev                  # painel em http://localhost:3000
```

Contas do seed, só para uso local (senha `senha-de-teste-123`): `superadmin@teste.local` (super-admin) e `gestor@teste.local` (gestor da "Empresa Demonstração"). Funcionária de teste: Ana, PIN `1234`.

App no celular ou emulador:

```bash
cd mobile
flutter run --dart-define=ZELAR_API=http://IP-DO-COMPUTADOR:3000
```

Não passe `ZELAR_DEVICE_KEY` no build: com ela o app pula o pareamento e usa a chave antiga de um aparelho só. Sem `ZELAR_API`, o app abre em modo demonstração, com o "Trabalhador de teste" (PIN `0125`) e ordens de exemplo; a Ana (PIN `1234`) só existe com o banco local do seed.

## Testes

```bash
cd backend && npm run typecheck && npm test   # regras do importador
cd backend && npm run test:db                 # isolamento entre empresas (precisa do Supabase local)
cd frontend && npm run lint && npm run build
cd mobile && flutter test
```

## Cadastros, passo a passo

O caminho de uma empresa nova até o primeiro serviço no celular. Os prints são de uma empresa inventada ("Metalúrgica Exemplo"), no ambiente local.

| Quem | Faz o quê | Onde |
| --- | --- | --- |
| Super-admin | Cria a empresa e convida o primeiro gestor | `/admin/empresas` |
| Gestor | Gestores, setores, equipamentos, atividades, funcionários, crachás | Painel, menu Configuração |
| Gestor | Inicia os setores e liga os celulares | Implantação e Celulares |
| Funcionário | Entra com crachá ou PIN e responde as atividades | App no celular |

### 1. Empresa (super-admin)

Em **Empresas → Nova empresa**: nome da empresa, nome e e-mail do gestor. O gestor recebe um convite por e-mail, cria a própria senha e entra direto no painel da empresa. Cada empresa só enxerga os próprios dados.

<img src="docs/img/painel-02-empresas.jpg" width="49%" alt="Lista de empresas"> <img src="docs/img/painel-03-nova-empresa.jpg" width="49%" alt="Nova empresa">

### 2. Gestores

Em **Gestores → Novo gestor**: nome e e-mail. Dois jeitos de dar o acesso:

- **Enviar convite:** a pessoa recebe o e-mail e escolhe a senha.
- **Usar senha temporária:** o painel mostra uma senha para passar em mãos; no primeiro acesso a pessoa troca.

Na mesma tela se gera nova senha e se desativa uma conta (o gestor desativado perde o acesso e os celulares que ele ligou com a própria senha deixam de funcionar). Nos dois casos, quem estava conectado com aquela conta sai de todos os aparelhos.

Até criar a própria senha (depois de convite, link de nova senha ou senha temporária), a conta só abre a tela **Minha senha**. Para trocar a senha depois, o painel pede a senha atual.

<img src="docs/img/painel-05-novo-gestor.jpg" width="49%" alt="Novo gestor">

### 3. Setores

Em **Equipamentos → Setores → Novo setor**: uma letra (A, B, C…) e um nome. A letra entra na tag dos equipamentos (`A - BRT`).

<img src="docs/img/painel-06-novo-setor.jpg" width="49%" alt="Novo setor"> <img src="docs/img/painel-07-setores.jpg" width="49%" alt="Setores">

### 4. Equipamentos e atividades

Em **Equipamentos → Novo equipamento**: setor, código (vira a tag `A - BRT`) e nome. Marca, modelo, potência e lubrificante são opcionais. Na tela do equipamento:

- **Foto da máquina:** é ela que o funcionário vê no celular para reconhecer onde está.
- **Componentes:** partes com tag própria (motor, redutor…).
- **Nova atividade:** onde, frequência (semanal, mensal, trimestral, semestral, anual), nome curto, como o funcionário responde (inspeção, ação ou medição com unidade e limites) e a descrição completa, que o app lê em voz alta.

Muitas atividades de uma vez: importe a planilha (veja [Importador da planilha](#importador-da-planilha), só por linha de comando).

<img src="docs/img/painel-08-novo-equipamento.jpg" width="49%" alt="Novo equipamento"> <img src="docs/img/painel-10-nova-atividade.jpg" width="49%" alt="Nova atividade">
<img src="docs/img/painel-09-equipamento.jpg" width="49%" alt="Tela do equipamento"> <img src="docs/img/painel-11-equipamentos.jpg" width="49%" alt="Lista de equipamentos">

### 5. Funcionários e crachás

Em **Funcionários → Novo funcionário**: foto (de frente, boa luz), nome, setores e um PIN de 4 números combinado com a pessoa. O celular só mostra a cada funcionário as tarefas dos setores marcados.

Depois, marque os funcionários e **Imprimir marcados**: folha A4 com crachás de 85 × 54 mm (foto, nome e QR code; o PIN não vai impresso). **Crachá perdido** gera um QR novo e o antigo para de funcionar.

<img src="docs/img/painel-12-novo-funcionario.jpg" width="49%" alt="Novo funcionário"> <img src="docs/img/painel-13-funcionarios.jpg" width="49%" alt="Funcionários">
<img src="docs/img/painel-14-crachas.jpg" width="49%" alt="Crachás para imprimir">

### 6. Implantação

Nada gera ordem até o setor ser iniciado. Em **Implantação**, cada setor mostra o que falta (equipamentos, atividades, responsável ativo). **Iniciar setor** pede a data de início e mostra a prévia: quantas ordens de cada frequência e o primeiro vencimento. Depois disso, as ordens são criadas sozinhas todo dia, até 60 dias à frente. **Desfazer** só funciona enquanto nenhuma ordem tem resposta.

<img src="docs/img/painel-15-implantacao.jpg" width="49%" alt="Implantação"> <img src="docs/img/painel-16-iniciar-setor.jpg" width="49%" alt="Iniciar setor">

### 7. Celular: baixar e ligar

1. No celular, abra **`/baixar`** do painel (ou o QR code na tela Celulares) e instale o APK.
2. Na primeira abertura, o app explica as cores em 3 passos e pede para ser **ligado à empresa**.
3. O gestor escolhe um jeito:
   - **Código:** em **Celulares → Ligar celular**, dá um nome ao aparelho e gera um código de 8 letras (vale 15 minutos, uso único, fica visível em "Códigos esperando o celular"). No app, **Tenho um código**.
   - **E-mail e senha** do gestor, digitados uma vez no próprio celular.
4. Em **Celulares**, o gestor vê os aparelhos ligados e pode **Revogar** (o app volta para a tela de ligar) ou **Excluir** um aparelho que não usa mais.

<img src="docs/img/painel-17-codigo-celular.jpg" width="49%" alt="Código do celular"> <img src="docs/img/painel-18-celulares.jpg" width="49%" alt="Celulares">

<img src="docs/img/painel-20-baixar.jpg" width="60%" alt="Página de download">

<img src="docs/img/app-01-como-funciona.jpg" width="24%" alt="Como funciona"> <img src="docs/img/app-02-ligar-com-senha.jpg" width="24%" alt="Ligar com e-mail e senha"> <img src="docs/img/app-03-ligar-com-codigo.jpg" width="24%" alt="Ligar com código">

### 8. No dia a dia, pelo app

1. **Entrar:** ler o crachá, digitar o PIN ou **Escolher pela foto** e depois o PIN. Quem usou o celular por último aparece primeiro.
2. **Ordens:** a lista mostra só as do funcionário (setores dele), com o equipamento e a frequência.
3. **Estou aqui:** confirma a máquina pela foto (ou lendo a etiqueta).
4. **Cada atividade:** verde *Tudo certo*, amarelo *Encontrei problema* (escolhe o tipo, foto e áudio), azul *Não consegui* (vira impedimento para o gestor), cinza *Não sei*. Segurar um botão lê o que ele faz.
5. **Sem internet:** tudo fica guardado no celular e vai sozinho quando a conexão volta (o app tenta a cada 5 minutos e ao reabrir).

<img src="docs/img/app-04-entrar.jpg" width="24%" alt="Entrar"> <img src="docs/img/app-05-escolher-foto.jpg" width="24%" alt="Escolher pela foto"> <img src="docs/img/app-06-pin.jpg" width="24%" alt="PIN"> <img src="docs/img/app-07-ordens.jpg" width="24%" alt="Ordens">
<img src="docs/img/app-08-estou-aqui.jpg" width="24%" alt="Estou aqui"> <img src="docs/img/app-09-item.jpg" width="24%" alt="Atividade"> <img src="docs/img/app-10-problema.jpg" width="24%" alt="Encontrei problema">

### 9. Quadro

O **Quadro** acompanha tudo ao vivo: *A fazer*, *Em execução*, *Impedida* (com o motivo), *Aguardando validação* e *Concluída*. Clicar numa ordem mostra cada resposta, com foto e áudio. O gestor **valida**, **devolve** com um motivo ou **cancela**; tudo fica registrado.

<img src="docs/img/painel-19-quadro.jpg" alt="Quadro">

Primeiro vencimento: semanal, mensal e trimestral seguem o calendário, e o período em andamento só conta se restar pelo menos metade dele; semestral e anual vencem um ciclo inteiro depois do início (e seguem contando a partir dessa data).

Para refazer os prints: `npx supabase db reset`, painel local ligado e `ZELAR_PRINTS=1 npx playwright test e2e/prints.spec.ts` (painel); os do app saem de um emulador com `--dart-define=ZELAR_API=http://10.0.2.2:3000`.

## Importador da planilha

Lê o calendário de manutenção (uma aba por setor, mais a lista de equipamentos) e cadastra tudo de uma vez. O layout está em [exemplos/ecogesso/README.md](exemplos/ecogesso/README.md); a planilha-modelo, em [exemplos/ecogesso/modelo-planilha.xlsx](exemplos/ecogesso/modelo-planilha.xlsx).

```bash
cd backend
npm run import:dry -- ../exemplos/ecogesso/modelo-planilha.xlsx   # simulação: nada é gravado
```

A simulação gera `backend/tools/importer/out/relatorio-conferencia.xlsx` (resumo, linhas rastreadas, pendências, tipos de instrução, cadastro). Planilhas e saídas ficam fora do git.

A carga (`npm run import:load -- <planilha.xlsx> --company=<id>`) reconhece cada atividade pelo conteúdo (setor, frequência, tag e texto): inserir linhas ou renomear a aba não duplica nem reescreve o histórico. Se faltar a aba de um setor que já tem atividades em uso, a carga para sem gravar nada. Para banco remoto, veja [docs/implantar.md](docs/implantar.md).
