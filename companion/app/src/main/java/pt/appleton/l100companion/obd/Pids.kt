package pt.appleton.l100companion.obd

/**
 * Definição de um PID do modo 01.
 *
 * @param torqueCode código curto que `functions/torqueParser.js` (DEFAULT_PIDS) reconhece;
 *   null = só para o ecrã/CSV (o backend não usa este valor).
 * @param everyCycles 1 = lido em todos os ciclos (dinâmica rápida: velocidade, RPM, …);
 *   N > 1 = lido de N em N ciclos (temperaturas, pressões lentas, contadores).
 * @param maxAgeMs para PIDs lentos: durante quanto tempo a última leitura válida ainda é
 *   considerada atual. Passado esse tempo deixa de ser enviada (fica "desatualizada"),
 *   em vez de repetir indefinidamente um valor velho.
 * @param decode devolve null quando a resposta indica que o valor não está disponível.
 */
data class PidDef(
    val pid: Int,
    val key: String,
    val label: String,
    val unit: String,
    val bytes: Int,
    val torqueCode: String? = null,
    val everyCycles: Int = 1,
    val maxAgeMs: Long = 0,
    val decode: (IntArray) -> Double?,
)

object Pids {

    private fun trim(a: Int) = (a - 128) * 100 / 128.0
    private fun pct(a: Int) = a * 100 / 255.0
    private fun signed16(hi: Int, lo: Int): Int = (hi * 256 + lo).let { if (it >= 32768) it - 65536 else it }

    /**
     * PIDs lidos em tempo real (só os que o carro disser que suporta).
     * Os rápidos vêm primeiro para que a velocidade/RPM sejam lidas no início do ciclo.
     */
    val LIVE: List<PidDef> = listOf(
        // --- Rápidos: todos os ciclos ---
        PidDef(0x0D, "speed", "Velocidade", "km/h", 1, torqueCode = "kd") { it[0].toDouble() },
        PidDef(0x0C, "rpm", "RPM", "rpm", 2, torqueCode = "kc") { (it[0] * 256 + it[1]) / 4.0 },
        PidDef(0x04, "load", "Carga do motor", "%", 1, torqueCode = "k4") { pct(it[0]) },
        PidDef(0x10, "maf", "Caudal de ar (MAF)", "g/s", 2, torqueCode = "k10") { (it[0] * 256 + it[1]) / 100.0 },
        PidDef(0x0B, "map", "Pressão admissão (MAP)", "kPa", 1, torqueCode = "k0b") { it[0].toDouble() },
        PidDef(0x11, "throttle", "Posição do acelerador", "%", 1, torqueCode = "k11") { pct(it[0]) },
        PidDef(0x06, "stft", "Correção curta (STFT B1)", "%", 1, torqueCode = "k06") { trim(it[0]) },
        PidDef(0x07, "ltft", "Correção longa (LTFT B1)", "%", 1, torqueCode = "k07") { trim(it[0]) },

        // --- Lentos: de N em N ciclos, com validade limitada ---
        PidDef(0x05, "coolant", "Temp. motor", "°C", 1, torqueCode = "k5", everyCycles = 4, maxAgeMs = 15_000) { it[0] - 40.0 },
        PidDef(0x0F, "intake", "Temp. admissão", "°C", 1, torqueCode = "kf", everyCycles = 4, maxAgeMs = 15_000) { it[0] - 40.0 },
        PidDef(0x23, "railPressureKpa", "Pressão da rampa", "kPa", 2, torqueCode = "k23", everyCycles = 4, maxAgeMs = 15_000) {
            10.0 * (it[0] * 256 + it[1])
        },
        PidDef(0x2C, "egrCmd", "EGR comandada", "%", 1, torqueCode = "k2c", everyCycles = 4, maxAgeMs = 15_000) { pct(it[0]) },
        PidDef(0x2D, "egrErr", "Erro da EGR", "%", 1, torqueCode = "k2d", everyCycles = 4, maxAgeMs = 15_000) { trim(it[0]) },
        PidDef(0x78, "egt", "Temp. gases de escape (sensor 1)", "°C", 9, torqueCode = "k78", everyCycles = 4, maxAgeMs = 15_000) {
            // Byte A indica os sensores disponíveis; B/C são a temperatura do sensor 1.
            if (it[0] and 0x01 == 0) null else (it[1] * 256 + it[2]) / 10.0 - 40.0
        },
        PidDef(0x7A, "dpf", "DPF pressão diferencial", "kPa", 3, torqueCode = "k7a", everyCycles = 4, maxAgeMs = 15_000) {
            // Byte A = bits de suporte; bit 0 = pressão diferencial disponível.
            if (it[0] and 0x01 == 0) null else signed16(it[1], it[2]) / 100.0
        },
        PidDef(0x5E, "fuelRate", "Caudal combustível", "L/h", 2, everyCycles = 4, maxAgeMs = 15_000) { (it[0] * 256 + it[1]) / 20.0 },
        PidDef(0x2F, "fuel", "Nível combustível", "%", 1, torqueCode = "k2f", everyCycles = 20, maxAgeMs = 60_000) { pct(it[0]) },
        PidDef(0x46, "ambient", "Temp. exterior", "°C", 1, torqueCode = "k46", everyCycles = 20, maxAgeMs = 60_000) { it[0] - 40.0 },
        PidDef(0x33, "baro", "Pressão atmosférica", "kPa", 1, torqueCode = "k33", everyCycles = 20, maxAgeMs = 60_000) { it[0].toDouble() },
        PidDef(0xA6, "odometer", "Odómetro", "km", 4, torqueCode = "a6", everyCycles = 20, maxAgeMs = 60_000) {
            ((it[0].toLong() shl 24) or (it[1].toLong() shl 16) or
                (it[2].toLong() shl 8) or it[3].toLong()) / 10.0
        },
        PidDef(0x31, "distClear", "Dist. desde apagar DTC", "km", 2, everyCycles = 60, maxAgeMs = 300_000) { (it[0] * 256 + it[1]).toDouble() },
    )

    private val NAMES = mapOf(
        0x01 to "Estado do monitor / MIL",
        0x03 to "Estado do sistema de combustível",
        0x04 to "Carga do motor",
        0x05 to "Temp. motor",
        0x06 to "Correção curta (STFT B1)",
        0x07 to "Correção longa (LTFT B1)",
        0x0A to "Pressão de combustível",
        0x0B to "Pressão admissão (MAP)",
        0x0C to "RPM",
        0x0D to "Velocidade",
        0x0F to "Temp. admissão",
        0x10 to "Caudal de ar (MAF)",
        0x11 to "Posição do acelerador",
        0x1C to "Norma OBD",
        0x1F to "Tempo desde o arranque",
        0x21 to "Dist. com luz de avaria",
        0x23 to "Pressão rampa de injeção",
        0x2C to "EGR comandada",
        0x2D to "Erro da EGR",
        0x2F to "Nível combustível",
        0x31 to "Dist. desde apagar DTC",
        0x33 to "Pressão atmosférica",
        0x42 to "Tensão do módulo",
        0x46 to "Temp. exterior",
        0x49 to "Posição pedal acelerador",
        0x5E to "Caudal combustível",
        0x78 to "Temp. gases de escape",
        0x7A to "DPF banco 1",
        0xA6 to "Odómetro",
    )

    fun name(pid: Int): String = NAMES[pid] ?: "—"

    fun isBlockMarker(pid: Int) = pid % 0x20 == 0
}
