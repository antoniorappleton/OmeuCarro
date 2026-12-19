# L100 / OmeuCarro — Plano do remake

Estado: **aprovado** · 19/12/2026 · fase 0 concluída (falta o backup), no ramo `feat/remake-fase0`

Decisões já tomadas:
- **Reestruturar por fases** sobre o stack atual (HTML/JS + Firebase), sem reescrever de raiz. A app continua a funcionar entre fases e o Torque/OBD não pára.
- **Frotas = espaços com membros.** Cada utilizador tem um espaço pessoal. Uma empresa cria um espaço "Frota" e convida pessoas com papéis. Os carros passam a pertencer ao espaço, não à pessoa.
- Plano escrito primeiro, código depois.

---

## 1. Ponto de partida (o que existe hoje)

| Área | Hoje | Problema |
|---|---|---|
| Dono dos dados | `veiculos/{id}.userId` (uma pessoa) | Impossível partilhar um carro ou gerir uma frota com várias pessoas |
| Prazos | `seguro`, `iuc` e `inspecao` como campos soltos no carro, mais `manutencoesPlaneadas` noutra subcoleção | Duas formas diferentes de guardar "algo que vence", e o cálculo está repetido em `veiculo.js` e em `functions/alerts.js` |
| Alertas | Função diária às 09:00 que só envia push | Não ficam guardados: não há lista na app, histórico, "tratado" ou "adiar". Se o push falha, o aviso perde-se |
| Torque | Uma chave global (`TORQUE_UPLOAD_KEY`) e `vehicleId` no URL | Numa frota, quem tiver a chave pode escrever em qualquer carro |
| Código | Firebase v8 global; `veiculo.js` com 4.200 linhas; `style.css` com 2.800 | Difícil de mudar sem partir; emojis e acentos estragados no texto |
| UI | Página do veículo com tudo (abastecimentos, documentos, manutenção, OBD, importação) | Demasiada informação num só ecrã; registar um abastecimento exige vários passos |

**O que se mantém:** a coleção `veiculos/{id}` e todas as subcoleções (`abastecimentos`, `viagens`, `leiturasObd`, `diagnosticos`, …), as Cloud Functions de viagens/OBD e os respetivos testes, os URLs atuais do Torque (com período de transição) e o PWA offline.

---

## 2. Novo modelo de dados

Princípio: **acrescentar, não mover.** Os carros ficam onde estão e ganham um campo `espacoId`. Assim, os dados de OBD e viagens não precisam de migração.

```
users/{uid}
  nome, email, fotoUrl
  espacoAtivo: "<espacoId>"           ← último espaço aberto
  espacos: { <espacoId>: "dono" | "gestor" | "condutor" }   ← espelho, mantido por função

espacos/{espacoId}
  nome: "Pessoal" | "Transportes Silva, Lda"
  tipo: "pessoal" | "frota"
  criadoPor: uid
  definicoes:
    moeda: "EUR", unidadeConsumo: "L/100km"
    alertas: { diasAviso: [30, 7, 1], kmAviso: 1000 }
  nif?, morada?                       ← só frotas, para relatórios

espacos/{espacoId}/membros/{uid}
  papel: "dono" | "gestor" | "condutor"
  nome, email, desde
  notificacoes: { push: true, email: false, resumoSemanal: true }

espacos/{espacoId}/convites/{codigo}
  email, papel, criadoPor, expiraEm, aceite: false

espacos/{espacoId}/alertas/{alertaId}     ← NOVO: os alertas passam a ser dados
  veiculoId, obrigacaoId?
  origem: "prazo" | "km" | "obd" | "consumo"
  severidade: "info" | "aviso" | "critico"
  titulo, mensagem, venceEm?, venceAosKm?
  estado: "ativo" | "adiado" | "resolvido"
  adiadoAte?, resolvidoPor?, resolvidoEm?
  criadoEm, atualizadoEm

veiculos/{veiculoId}                      ← mantém-se
  espacoId                                ← NOVO
  condutores: [uid, …]                    ← NOVO (frotas)
  condutorNome?                           ← condutor sem conta na app
  etiquetas: ["Comercial", "Lisboa"]      ← NOVO (agrupar frota)
  estado: "ativo" | "inativo" | "vendido" ← substitui o booleano ativo
  resumo: { proximoPrazo, alertasAtivos, severidadeMax, consumoMedio, custoMes }  ← cache para listas rápidas
  userId                                  ← mantido durante a transição, depois deixa de ser usado
  integracoes.torque: { chaveHash, criadaEm }   ← chave por veículo

veiculos/{id}/obrigacoes/{id}             ← NOVO: tudo o que vence num só formato
  tipo: "seguro" | "iuc" | "inspecao" | "revisao" | "pneus" | "distribuicao" | "outro"
  titulo
  venceEm?        (data)
  venceAosKm?     (km)
  recorrencia?: { meses?, km? }
  ultimaRealizacao?: { data, km, custo, reparacaoId? }
  fornecedor?, apolice?, notas?
  documentoId?    (liga ao comprovativo em documentos)

veiculos/{id}/despesas/{id}               ← NOVO: portagens, estacionamento, lavagem, multas, outros
  categoria, valor, data, km?, condutor?, notas, comprovativoId?

veiculos/{id}/abastecimentos, reparacoes, documentos, viagens, leiturasObd, diagnosticos, …   ← mantêm-se
```

### Porquê assim
- **Uma obrigação substitui** `seguro`, `iuc`, `inspecao` e `manutencoesPlaneadas`. Um único cálculo de estado (em dia, a vencer ou em atraso, por data e/ou km) serve a app, os alertas e os relatórios.
- **Os alertas ficam guardados** com um id determinístico (`{veiculoId}_{obrigacaoId}_{venceEm}`). A função diária faz `set` idempotente: não há duplicados e o push passa a ser só uma forma de entrega.
- **O `resumo` no carro** permite que a lista de uma frota com 200 carros carregue com 200 leituras, em vez de ler as subcoleções todas.

### Papéis

| Ação | Dono | Gestor | Condutor |
|---|:-:|:-:|:-:|
| Ver todos os carros do espaço | ✅ | ✅ | só os atribuídos |
| Criar/editar/apagar carros, prazos e documentos | ✅ | ✅ | — |
| Registar abastecimento, despesa ou km | ✅ | ✅ | ✅ (carros atribuídos) |
| Ver custos e relatórios da frota | ✅ | ✅ | — |
| Resolver ou adiar alertas | ✅ | ✅ | só os seus carros |
| Convidar membros e mudar papéis | ✅ | ✅ (exceto donos) | — |
| Apagar o espaço | ✅ | — | — |

As regras do Firestore verificam o papel com `get(/espacos/$(espacoId)/membros/$(request.auth.uid))`. Durante a transição continua a valer também `userId == auth.uid`.

---

## 3. Alertas, de raiz

1. **Uma só fonte de cálculo.** `js/domain/prazos.js` calcula o estado de cada obrigação e é partilhado com `functions/` através de cópia automática, como já acontece com o `tripMetrics.js`, mas com um passo de build em vez de cópia à mão.
2. **Função diária reescrita (`gerarAlertas`).** Percorre os espaços e os seus carros, escreve ou atualiza `espacos/{id}/alertas` e só depois notifica.
   - Envia push apenas quando o alerta é novo ou muda de severidade. Acabam-se as cinco notificações repetidas para o mesmo seguro.
   - Destinatários: os gestores e donos do espaço e os condutores do carro, conforme as preferências de cada um.
   - Faz novas tentativas quando o envio falha, o que resolve um pendente já identificado.
3. **Alertas de OBD e consumo** (bateria fraca, temperatura, consumo anormal) entram na mesma coleção, com `origem: "obd"`.
4. **Centro de alertas na app:** separador com contador, agrupado por gravidade e depois por carro. Cada alerta tem três ações:
   - **Tratar:** abre o formulário certo (por exemplo, renovar o seguro → nova data de validade e valor). A obrigação avança para o próximo ciclo e o alerta fica resolvido.
   - **Adiar** 1, 7 ou 30 dias.
   - **Ver carro.**
5. **Resumo semanal opcional** para gestores de frota: "3 inspeções este mês, 1 seguro em atraso".
6. **Sugestões automáticas ao criar um carro** a partir da data da matrícula, sempre com "confirmar":
   - **Inspeção** (ligeiros de passageiros): 4 anos após a matrícula, depois de 2 em 2 anos até aos 8, depois anual.
   - **IUC:** no mês da matrícula.

---

## 4. UI/UX

### Princípios
- **A ação mais comum em menos de 3 toques:** registar um abastecimento.
- **Primeiro o que precisa de atenção, depois o detalhe.** Cada carro mostra uma cor de estado (verde, âmbar ou vermelho) antes dos números.
- **O mesmo produto para privados e para frotas.** A UI adapta-se ao tipo de espaço e ao papel, sem uma app à parte.
- **Mostrar só o que faz sentido.** O separador Saúde/OBD só aparece se o carro tiver o Torque ligado. Os campos de frota (condutor, etiquetas) só aparecem em espaços de frota.

### Navegação
- **Telemóvel**, barra inferior com 5 itens: Início · Veículos · **＋ Registar** (botão central) · Alertas (contador) · Mais.
- **Desktop:** barra lateral, que já existe e é reaproveitada, com o **seletor de espaço** no topo ("Pessoal ▾ / Transportes Silva").
- O botão **＋ Registar** abre uma folha com quatro opções: Abastecimento · Despesa · Km atuais · Reparação. O carro vem pré-selecionado: o último usado ou o atribuído ao condutor.

### Ecrãs

| Ecrã | Privado | Frota (gestor) | Condutor |
|---|---|---|---|
| **Início** | Cartão do carro principal, próximos prazos, consumo e custo do mês | KPIs (carros, alertas críticos, custo do mês, €/km) e lista "precisa de atenção" | Os seus carros e o botão Registar em destaque |
| **Veículos** | Cartões com foto e estado | Tabela pesquisável, com filtros por estado, etiqueta e condutor e agrupamento por etiqueta; exportação CSV | Só os atribuídos |
| **Veículo** | Separadores: **Resumo · Registos · Prazos · Documentos · Saúde** | O mesmo, mais o condutor e o histórico de condutores | Resumo e Registos |
| **Alertas** | Lista por gravidade | Igual, mais um filtro por carro e por condutor | Os seus |
| **Mais** | Perfil, definições, mapa, viagem ao vivo | Mais: membros e convites, relatórios da frota, dados da empresa | Perfil |

### Primeira utilização
1. "Para que vais usar o L100?" → **Os meus carros** ou **Gerir uma frota** (cria o espaço com nome e NIF opcional).
2. Adicionar o primeiro carro, com só 4 campos obrigatórios (nome/modelo, matrícula, combustível, km atuais). O resto fica para depois.
3. Prazos sugeridos a partir da matrícula: "Confirma estas datas?"
4. Frota: "Convidar condutores" (pode saltar-se; o condutor também pode existir só como nome).

### Design system
- Tokens em `css/tokens.css` (cores, estados, espaçamentos, raios, sombras, tipografia), com tema claro e escuro.
- Componentes reutilizáveis: cartão, chip de estado, lista, tabela, botão, folha inferior (bottom sheet) em vez de modais em telemóvel, estado vazio com ação e skeleton de carregamento.
- O `style.css` de 2.800 linhas é substituído por `tokens.css`, `base.css`, `components.css` e um CSS por página.
- Texto todo em PT-PT, em UTF-8 (corrige os emojis e acentos estragados).
- Acessibilidade: contraste AA, alvos de toque ≥ 44 px, `aria` nos separadores e foco visível.

---

## 5. Estrutura do código

```
public/                     ← o Hosting passa a publicar só esta pasta (acaba a lista de exclusões)
  index.html, pages/*.html, manifest.json, service-worker.js
  css/  tokens.css · base.css · components.css · pages/*.css
  js/
    core/     firebase.js (SDK modular v11 por CDN, sem build) · auth.js · router-guard.js · espaco.js (espaço ativo e papel)
    data/     repositórios por entidade: veiculos.js · obrigacoes.js · abastecimentos.js · despesas.js · alertas.js · espacos.js · membros.js
    domain/   regras puras, sem Firebase: prazos.js · consumos.js · custos.js · estadoVeiculo.js · tripMetrics.js
    ui/       componentes: sheet.js · toast.js · statusChip.js · table.js · forms.js
    pages/    um ficheiro pequeno por página; veiculo/ partido em resumo.js · registos.js · prazos.js · documentos.js · saude/*.js
functions/
  shared/     ← cópia gerada de js/domain (prazos, tripMetrics)
  espacos.js (convites, papéis, espelho em users.espacos) · alertas.js (gerarAlertas) · torque.js · …
tests/
  domain/ (node:test) · rules/ (emulador: 2 utilizadores, 3 papéis) · functions/ (já existem)
```

- **Firebase v8 → v11 modular**, por CDN e com módulos ES, sem passo de build, como no NannyMeals.
- **As páginas só falam com `data/`.** Nenhuma página chama `db.collection(...)` diretamente. Isto permite mudar o modelo sem mexer na UI.
- **CI no GitHub Actions** com os testes de domínio, regras e functions em cada push.

---

## 6. Migração dos dados atuais

Script idempotente `functions/scripts/migrar-espacos.js`, executado com o Admin SDK e com um modo `--dry-run`:

1. **Backup:** `gcloud firestore export` antes de tudo.
2. Para cada utilizador com carros:
   - cria o espaço `pessoal_{uid}` (tipo pessoal) com o membro `dono`;
   - define `users/{uid}.espacoAtivo` e `espacos`.
3. Para cada carro:
   - `espacoId = pessoal_{userId}`;
   - `estado` a partir de `ativo`;
   - `etiquetas: []`.
4. Converte `seguro`, `iuc`, `inspecao` e cada `manutencoesPlaneadas` em `obrigacoes`. Os campos antigos ficam, só para leitura, até ao fim da fase 3.
5. Calcula o `resumo` de cada carro.
6. Gera os alertas iniciais **sem push**, para ninguém receber uma avalanche de notificações no dia da migração.

**Regras de transição:** dá acesso quem for dono pelo `userId` **ou** membro do `espacoId`. O `userId` só é removido das regras depois de todos os carros estarem migrados e verificados.

**Torque:** cada carro recebe uma chave própria, gerada em Definições → Integrações. A chave global continua aceite durante 60 dias e depois é desligada, o que também resolve o pendente de "chave por cabeçalho".

---

## 7. Fases

Cada fase termina com deploy e com a app a funcionar.

| Fase | Conteúdo | Resultado visível |
|---|---|---|
| **0. Preparação** | Corrigir a codificação UTF-8; mover a app para `public/`; testes das regras atuais com 2 utilizadores; CI; backup | Textos corrigidos; base segura para mexer |
| **1. Fundações de dados** | Espaços, membros, `espacoId` nos carros; camada `data/` com o SDK modular; regras de transição; script de migração | Nada muda para o utilizador (o espaço pessoal é invisível), mas a estrutura já suporta frotas |
| **2. Design system e navegação** | Tokens e componentes; nova navegação com o ＋ Registar; novo Início; nova lista de Veículos; Resumo do veículo; primeira utilização | A app com cara nova e registo rápido |
| **3. Prazos e alertas** | Obrigações unificadas; separador Prazos; `gerarAlertas`; centro de alertas com Tratar/Adiar; preferências de notificação; sugestões de IPO/IUC | Alertas fiáveis, sem repetições e geríveis na app |
| **4. Frotas** | Criar espaço de frota, convites e papéis; seletor de espaço; atribuição de condutores; vista de condutor; despesas; etiquetas; relatórios da frota (PDF/CSV) | Uma empresa consegue gerir a frota com a equipa |
| **5. Saúde/OBD no novo layout** | Partir o `veiculo.js` (OBD, viagens, diagnósticos, importação) em módulos; chaves Torque por carro; Saúde só quando há integração | Página do veículo leve; Torque seguro em frotas |

Ordem sugerida: 0 → 1 → 2 → 3 → 4 → 5. A fase 5 pode avançar em paralelo com a 4, se for preciso.

### Fase 0: o que ficou feito (19/12/2026)
- **Codificação:** 35 ficheiros corrigidos para UTF-8 (emojis e acentos), sem BOM. `tools/check-encoding.js` falha se voltarem a aparecer.
- **Pasta `public/`:** o Hosting publica só esta pasta (`firebase.json`); `docs/`, `functions/`, `README.md` e outros já não ficam acessíveis. Os URLs da app não mudam. Os scripts Node de `js/maintenance` passaram para `tools/maintenance`.
- **Nome:** removidas as páginas mortas `login.html` e `register.html` ("Fuel Manager") e o `css/auth.css` que só elas usavam.
- **Testes das regras:** `tests/rules/`, 22 testes com dois utilizadores e um visitante. Passam todos.
- **Functions:** os 58 testes passam, incluindo os 2 de emulador que até aqui ficavam sempre saltados.
- **CI:** `.github/workflows/ci.yml` corre a verificação de codificação, os testes das functions e as regras no emulador.
- **Versão:** `?v=41` e caches `static`/`runtime` v41. A cache dos mosaicos do mapa fica em v40, para não apagar as zonas guardadas offline.
- **Emulador do Firestore:** passou para a porta 8085 (a 8080 chocava com o Apache).

**Falta o backup**, a fazer antes da fase 1. Exige o Google Cloud SDK (`gcloud`, que não está instalado neste PC) e um bucket:
```bash
gcloud storage buckets create gs://omeucarro-d3889-backups --project omeucarro-d3889 --location europe-west1
gcloud firestore export gs://omeucarro-d3889-backups/$(date +%Y-%m-%d) --project omeucarro-d3889
```
Em alternativa, a [consola do Firestore](https://console.cloud.google.com/firestore/databases/-default-/import-export?project=omeucarro-d3889) faz o mesmo export sem instalar nada.

### Fase 2, 1.ª parte: o que ficou feito (19/12/2026)
A pedido, a fase 2 (UI) avançou antes da fase 1 (dados). Os ecrãs novos leem os dados através de `js/data/frota.js`; na fase 1 muda só esse ficheiro.
- **Design system:** `css/ui.css` com tokens de estado (crítico, aviso, em dia, info) e componentes (cartão do veículo, chips, matrícula PT, KPIs, lista de alertas, folha inferior, navegação, pesquisa e filtros). Funciona em tema claro e escuro.
- **Domínio:** `js/domain/prazos.js` calcula o estado de cada carro (seguro, inspeção, IUC, manutenções por km/tempo, reserva de combustível, datas em falta, km desatualizados), com 11 testes em `tests/domain/`, incluídos na CI. Será partilhado com a função de alertas na fase 3.
- **Navegação única** (`js/ui/nav.js`): Início · Veículos · ＋ Registar · Alertas · Mais no telemóvel, e uma barra lateral com "Registar" no desktop, com contador de alertas. Aplicada a todas as páginas com navegação.
- **Início** (`dashboard.html`): "Precisa de atenção", números do mês (com comparação com o mês anterior) e cartões dos veículos, ordenados por urgência.
- **Veículos:** cartões novos, pesquisa, filtros por estado e abertura do modal por endereço (`?novo=1`, `?editar=<id>`).
- **Alertas** (`alertas.html`, nova): todos os prazos agrupados em Urgente, A vencer e Para completar.
- **Página do veículo:** passou a abrir o separador pedido no endereço (`#manutencoes`, `#docs`), que os botões já usavam mas que era ignorado.
- **Removido:** `home.js` e `dashboard.js`, que só o painel antigo usava. Acrescentados ao sprite os ícones em falta (`alert-triangle`, `thermometer`, `zap`) e dois novos (`more`, `shield`).

### Fase 2, 2.ª parte (19/12/2026)
- **Abastecer** (`abastecer.html`): carro já escolhido, foco nos km, litros e total pago (o preço por litro é calculado), "Atestei o depósito" lembrado por carro, o resto em "Mais detalhes". **Corrige um erro antigo:** a página chamava uma função inexistente e nenhum abastecimento feito por ela era guardado.
- **Página do veículo em separadores:** Resumo (números, custos, consumo e autonomia), Registos (abastecimentos e reparações), Prazos (lista do domínio, planos de manutenção e lembretes), Documentos e Saúde (o antigo modal OBD, agora em linha). Os botões flutuantes desapareceram; as acções passaram a uma fila compacta. O endereço abre o sítio certo: `#abastecimentos`, `#reparacoes`, `#nova-reparacao`, `#manutencoes`, `#novo-plano`, `#novo-documento`, ou o nome do separador. O "Registar" da navegação usa estes atalhos.
- Lógica dos separadores em `js/pages/veiculo-separadores.js`; `veiculo.js` avisa quando está pronto (`l100:veiculo-pronto`). Dividir `veiculo.js` (≈4 150 linhas) por separador fica para quando a fase 1 mudar a origem dos dados.

Próximo na fase 2: primeira utilização (pessoal/frota). A fase 1 (espaços, membros, migração) espera pelo backup do Firestore.

---

## 8. Decisões (19/12/2026)

1. **Nome do produto: L100.** "OmeuCarro" fica só como nome do repositório e do projeto Firebase. Na fase 0, o texto visível passa todo a "L100" (por exemplo, nas antigas login.html e register.html, que diziam "Fuel Manager").
2. **As frotas passam a ser pagas.** A fase 4 inclui limites por plano (por exemplo, o espaço pessoal grátis e a frota grátis até N carros) e a faturação. O fornecedor de pagamentos e os preços ficam por decidir antes da fase 4. O modelo de dados reserva `espacos/{id}.plano: { tipo, limiteVeiculos, validoAte }` desde a fase 1.
3. **Condutores sem conta: sim.** Um condutor pode ser só um nome no carro (`condutorNome`) ou um membro convidado com acesso à app.
4. **Exportação para contabilidade: sim.** Na fase 4, CSV/Excel de custos por carro e por mês (abastecimentos, reparações e despesas, com IVA quando indicado e o NIF do espaço).
5. **Alertas só por push.** Sem email; o resumo semanal dos gestores também segue por push.
