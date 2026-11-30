# L100 Companion (Android) — P0

Protótipo **descartável** da Fase 3 (ver `l100-companion-fase3.md` no projeto Appleton Labs).
Objetivo: provar que o telemóvel fala com o adaptador ELM327 "OBDII" e descobrir que PIDs o Dacia Logan suporta.

> Esta pasta está excluída do Firebase Hosting (`firebase.json` → `"companion/**"`).

## Compilar e instalar
1. Android Studio → **Open** → escolher a pasta `companion/` (não a raiz do L100).
2. Esperar pelo *Gradle sync* (descarrega Gradle 8.11.1, AGP 8.7.3, Kotlin 2.0.21). Se o Android Studio sugerir atualizar o AGP, pode aceitar.
3. Telemóvel com *Depuração USB* ativa → ▶ Run.

## Teste no carro
1. **Fechar o Torque** (o adaptador só aceita uma app de cada vez).
2. Ligar a ignição (motor ligado ou só ignição).
3. Abrir a app → escolher **OBDII** → **Ligar**.
4. Confirmar: lista de PIDs suportados + valores ao vivo a mudar.
5. **Gravar CSV** durante ~5 min de condução (com outra pessoa a conduzir ou telemóvel no suporte) → **Parar** → **Partilhar** (CSV + registo bruto).

## Critério de conclusão do P0
- Lista de PIDs do Logan obtida.
- RPM, velocidade e temperatura coerentes com o Torque.

## Enviar diretamente para a L100 (sem o Torque Pro)
A app envia dados para o mesmo endpoint que o Torque Pro usa no "Upload to
webserver" (`uploadTorqueData`, em `functions/torque.js`). Os campos que não
existiam no parser da L100 (como pressão da rampa `k23`) exigem que o backend e
a página "Viagem ao Vivo" estejam atualizados em conjunto com esta versão da app.

1. Abrir o ecrã da app → no cartão **"Enviar para a L100 (sem Torque)"**:
   - **Vehicle ID**: o id que aparece no URL quando abres o veículo na L100
     (`veiculo.html?id=XXXXX` → copia o `XXXXX`).
   - **Chave**: a mesma password/key que já tens configurada na URL de
     "Upload to webserver" do Torque Pro (campo `key=` ou `password=` dessa
     URL — é o segredo `TORQUE_UPLOAD_KEY`).
   - **Endpoint**: já vem preenchido (`uploadTorqueData`, região
     `us-central1`); só mudar se o projeto tiver outra região.
2. Ligar o interruptor. Só tem efeito depois de **Ligar** ao adaptador.
3. Ligar ao OBDII como habitualmente. Os valores são enviados no máximo a
   cada 2s, só os que o carro suportar (ver `Pids.LIVE` → `torqueCode`):
   - em todos os ciclos: velocidade, RPM, carga, MAF, MAP, acelerador,
     correções de combustível STFT/LTFT;
   - de 4 em 4 ciclos (válidos 15 s): temp. motor/admissão, pressão da rampa
     (`k23`), EGR comandada/erro, EGT do primeiro sensor disponível (`k78`) e
     pressão diferencial do DPF;
   - de 20 em 20 ciclos (válidos 60 s): nível de combustível, temp. exterior,
     pressão atmosférica, odómetro;
   - tensão (`ATRV`) em todos os ciclos.
   Um valor sem resposta não é enviado (nunca como zero); um PID que falha
   5 vezes seguidas fica 30 s em pausa. O `time` enviado é o instante da
   leitura da velocidade, não o do envio. O estado do envio aparece por
   baixo do endpoint.

   Os PIDs `k23` e `k78` são standard Mode 01 e só são consultados quando a ECU
   os anuncia como suportados. A leitura de EGT requer a resposta completa e o
   bit de disponibilidade do sensor 1; não são usados PIDs Renault personalizados.
   Os dados de pressão/EGT são observações, não um diagnóstico por si só.
4. Confirmar na L100: Veículo → **Viagem ao Vivo** deve atualizar ao vivo,
   tal como já acontecia com o Torque.

Nota: o adaptador OBD só aceita uma ligação de cada vez — continua a não
poderes ter o Torque Pro aberto ao mesmo tempo.

## Estrutura
- `obd/RfcommTransport.kt` — ligação Bluetooth clássica (3 métodos, para clones).
- `obd/Elm327Client.kt` — comandos AT, leitura até `>`, PIDs suportados, `ATRV`.
- `obd/Pids.kt` — PIDs e fórmulas.
- `net/L100Uploader.kt` — envio HTTP para `uploadTorqueData`, usando os mesmos
  códigos curtos de PID que o Torque Pro (`DEFAULT_PIDS` em `functions/torque.js`).
- `MainViewModel.kt` / `MainActivity.kt` — ecrã único de teste.
- `CsvLogger.kt` — gravação `;` em `Android/data/pt.appleton.l100companion/files/logs/`.

## Ecrã desligado / segundo plano (v0.0.3)
Depois de **Ligar**, a leitura corre num serviço em primeiro plano (notificação
"L100 Companion" com o estado e um botão **Desligar**), com WakeLock parcial —
continua com o ecrã apagado ou com outra app à frente (ex.: GPS).
- No cartão **"Ecrã desligado / segundo plano"**, autorizar notificações e
  **"Permitir correr sem restrições de bateria"** (sem isto alguns fabricantes
  matam o serviço).
- Se o adaptador perder a ligação (ex.: ao dar à chave), a app volta a ligar
  sozinha (2s, 4s… até 10s) até carregar em **Parar/Desligar**.
