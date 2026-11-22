package com.rzcodes.nota.floatingmic

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.io.File

/**
 * Debug builds only: dictates a 16 kHz mono WAV through the floating mic, as
 * if spoken, into the text box in use. An emulator's microphone can't be
 * given words, so this is how the whole path (Hohe, punctuation, typing into
 * another app) is checked:
 * `adb shell am broadcast -n com.rzcodes.nota/.floatingmic.DebugDictation --es wav <path>`
 */
class DebugDictation : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val path = intent.getStringExtra("wav") ?: return
        FloatingMicService.instance?.dictateFile(File(path))
    }
}
