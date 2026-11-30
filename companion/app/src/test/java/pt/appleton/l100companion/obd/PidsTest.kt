package pt.appleton.l100companion.obd

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PidsTest {
    @Test
    fun `decodes standard fuel rail pressure in kPa`() {
        val pid = Pids.LIVE.single { it.pid == 0x23 }

        assertEquals(2_580.0, pid.decode(intArrayOf(0x01, 0x02))!!, 0.0)
        assertEquals("k23", pid.torqueCode)
    }

    @Test
    fun `decodes first available exhaust temperature sensor`() {
        val pid = Pids.LIVE.single { it.pid == 0x78 }
        val response = intArrayOf(0x01, 0x18, 0x9C, 0, 0, 0, 0, 0, 0)

        assertEquals(590.0, pid.decode(response)!!, 0.0)
        assertEquals(9, pid.bytes)
        assertNull(pid.decode(intArrayOf(0, 0x18, 0x9C, 0, 0, 0, 0, 0, 0)))
    }
}
