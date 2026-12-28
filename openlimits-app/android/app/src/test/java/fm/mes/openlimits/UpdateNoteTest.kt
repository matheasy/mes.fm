package fm.mes.openlimits

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdateNoteTest {
    private val day = 24L * 3600 * 1000
    @Test fun nothingWithoutANewerVersion() = assertFalse(UpdateNote.due(0, 0, 0, 100 * day))
    @Test fun showsANewVersion() = assertTrue(UpdateNote.due(9, 0, 0, 100 * day))
    @Test fun laterKeepsItAwayForThreeDays() { assertFalse(UpdateNote.due(9, 9, 100 * day, 102 * day)); assertTrue(UpdateNote.due(9, 9, 100 * day, 104 * day)) }
    @Test fun aVersionAfterThatShowsAtOnce() = assertTrue(UpdateNote.due(10, 9, 100 * day, 101 * day))
}
