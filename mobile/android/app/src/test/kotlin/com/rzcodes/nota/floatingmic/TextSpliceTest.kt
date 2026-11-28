package com.rzcodes.nota.floatingmic

import org.junit.Assert.assertEquals
import org.junit.Test

class TextSpliceTest {
    @Test
    fun fillsAnEmptyTextBox() {
        assertEquals(Spliced("ሰላም።", 4), splice("", 0, 0, "ሰላም።"))
    }

    @Test
    fun addsASpaceAfterAWord() {
        assertEquals(Spliced("ነገ ሰላም።", 7), splice("ነገ", 2, 2, "ሰላም።"))
    }

    @Test
    fun keepsAnExistingSpace() {
        assertEquals(Spliced("ነገ ሰላም።", 7), splice("ነገ ", 3, 3, "ሰላም።"))
    }

    @Test
    fun spacesWordsOnBothSidesInTheMiddle() {
        assertEquals(Spliced("ነገ ሰላም ጠዋት", 7), splice("ነገ ጠዋት", 3, 3, "ሰላም"))
        assertEquals(Spliced("ነገ ሰላም ጠዋት", 7), splice("ነገጠዋት", 2, 2, "ሰላም"))
    }

    @Test
    fun noSpaceBeforePunctuation() {
        assertEquals(Spliced("ነገ ሰላም።", 6), splice("ነገ።", 2, 2, "ሰላም"))
    }

    @Test
    fun replacesTheSelection() {
        assertEquals(Spliced("ነገ ሰላም", 6), splice("ነገ ጠዋት", 3, 6, "ሰላም"))
        assertEquals(Spliced("ነገ ሰላም", 6), splice("ነገ ጠዋት", 6, 3, "ሰላም"))
    }

    @Test
    fun aMissingCursorMeansTheEnd() {
        assertEquals(Spliced("ነገ ሰላም", 6), splice("ነገ", -1, -1, "ሰላም"))
        assertEquals(Spliced("ነገ ሰላም", 6), splice("ነገ", 9, 9, "ሰላም"))
    }
}
