package com.rzcodes.nota.floatingmic

/** A text box's text with dictated words put in, and where the cursor goes after them. */
data class Spliced(val text: String, val cursor: Int)

/**
 * Puts [words] into [text] in place of the selection [start]..[end] (the
 * cursor when they are equal), with a space on either side where a word
 * would otherwise run into them. Out-of-range or missing selections (-1, as
 * some apps report) mean the end of the text.
 */
fun splice(text: String, start: Int, end: Int, words: String): Spliced {
    val valid = start in 0..text.length && end in 0..text.length
    val from = if (valid) minOf(start, end) else text.length
    val to = if (valid) maxOf(start, end) else text.length
    val before = text.substring(0, from)
    val after = text.substring(to)
    val lead = if (before.isNotEmpty() && !before.last().isWhitespace()) " " else ""
    val trail = if (after.isNotEmpty() && after.first().isLetterOrDigit()) " " else ""
    val inserted = lead + words + trail
    return Spliced(before + inserted + after, before.length + inserted.length)
}
