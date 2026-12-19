# 🚗 L100 - Gestão Inteligente de Veículos

O **L100** é uma Progressive Web App (PWA) de alto desempenho desenhada para simplificar a gestão total do seu veículo. Combinando um design premium glassmórfico com funcionalidades avançadas de geolocalização e PWA, o L100 coloca o controlo total do seu carro na palma da sua mão.

---

## ✨ Funcionalidades Principais (v3.3.0)

- **💎 Design Premium Glassmórfico**: Interface moderna e fluida com suporte total nativo para **Modo Escuro** e **Modo Claro**, focada na facilidade de uso em dispositivos móveis.
- **🖥️ Sidebar de Gestão de Frotas (Desktop)**: Navegação lateral persistente em ecrãs grandes, com painéis do mapa e KPIs reformulados para um visual profissional de gestão de frota; em mobile mantém-se a navegação por rodapé.
- **🗺️ Mapa & Localização Avançada**:
  - Favoritos com geocoding automático (Nominatim API).
  - Sugestões inteligentes de nomes de locais e autocomplete de moradas.
  - Simulador de custos de viagem direto no mapa.
- **📊 Monitorização Real (OBD-II)**: Integração via Torque Pro para leitura de telemetria em tempo real (RPM, velocidade, combustível).
- **🏁 Métricas de Viagem**: Visor *Viagem ao Vivo* e resumo por viagem com distância, duração, consumo, custo, tempo ao ralenti, acelerações/travagens bruscas, aquecimento do motor, bateria e score de condução. Em carros sem MAF/fluxo de combustível (ex.: diesel), a distância é integrada a partir da velocidade OBD e o consumo é estimado com a média real dos abastecimentos (assinalado com "~"). Cálculo partilhado entre app e Cloud Functions em `tripMetrics.js`.
- **🩺 Diagnóstico OBD por viagem**: Check-up indicativo, qualidade dos dados, alertas críticos e finalização explícita da viagem no visor ao vivo. O visor mostra sensores extra quando a ECU os disponibiliza (carga, MAP, MAF, temperatura de escape, pressão da rampa, EGR) e os alertas de bateria toleram alternadores de carga inteligente (12,0–12,5 V em marcha).
- **📄 Relatórios PDF**: Pré-visualização e exportação A4 de abastecimentos, viagens, saúde OBD e manutenção, com intervalo, secções selecionáveis e metodologia.
- **🛠️ Gestão de Manutenções**: Controlo de prazos de Seguro, IUC e IPO com notificações inteligentes.
- **⛽ Histórico de Abastecimentos**: Análise detalhada de consumos (L/100km) e gastos acumulados por veículo.
- **📱 PWA de Última Geração**:
  - Instalação como App nativa.
  - Suporte Offline robusto com Service Worker v43, incluindo os recursos de exportação PDF em cache quando instalados online.
  - Cache versionado para atualizações instantâneas.

---

## 🏗️ Estrutura do Projeto

O site publicado é só a pasta `public/`. O resto do repositório nunca é publicado.
- `public/`: a app (PWA).
  - `pages/`: páginas HTML.
  - `js/`: lógica (core, modules, utils).
  - `css/`: estilos.
  - `assets/`: ícones e imagens.
- `functions/`: Cloud Functions (Torque/OBD, viagens, alertas) e os seus testes.
- `tests/rules/`: testes das regras do Firestore (emulador).
- `tools/`: scripts de manutenção e o verificador de codificação (`check-encoding.js`).
- `docs/`: documentação, incluindo o plano do remake em `docs/remake/PLANO-REMAKE.md`.

### Testes

```bash
node tools/check-encoding.js
npm --prefix functions test
# Com o emulador (o firebase-tools recente exige Java 25+):
firebase emulators:exec --only functions,firestore --project demo-omeucarro "npm --prefix functions test && npm --prefix tests/rules test"
```

A CI no GitHub Actions (`.github/workflows/ci.yml`) corre tudo isto em cada push.

Para testar a app localmente, o Live Server já está configurado para servir a pasta `public/`.

---

## 🔌 Integração com Torque Pro

Para monitorização em tempo real, configure o seu **Torque Pro**:
1. Vá a **Settings → Data Logging & Upload**.
2. Ative **Upload to webserver**.
3. Configure o URL da sua instância Firebase com a chave de acesso do veículo.

---

## 👨‍💻 Autor

**António Appleton**  
📧 [antonioappleton@gmail.com](mailto:antonioappleton@gmail.com)  
🔗 GitHub: [@antoniorappleton](https://github.com/antoniorappleton)

---

## 🌐 Aceder à App

Disponível em qualquer dispositivo através do link:

👉 **[Abrir L100 App (Produção)](https://omeucarro-d3889.web.app)**
