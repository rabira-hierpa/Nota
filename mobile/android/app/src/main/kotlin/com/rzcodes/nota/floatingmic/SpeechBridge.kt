package com.rzcodes.nota.floatingmic

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.rzcodes.nota.NotaEngine
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/**
 * Asks Nota's Dart side (lib/features/speech/floating_mic/) to turn a
 * recording into text, with the app's own Hohe. The engine may have only
 * just started, before Dart listens: a call nobody answered yet is tried
 * again for a while. Main thread only.
 */
class SpeechBridge(private val context: Context) {
    /** Whether speech can run, why not, and the words the bubble shows, in the app's language. */
    data class Prepared(val ready: Boolean, val message: String?, val words: Map<String, String>)

    /** The text heard, or why there is none. */
    data class Heard(val text: String?, val error: String?)

    private val main = Handler(Looper.getMainLooper())

    /** Loads Hohe while the person speaks, and keeps it loaded until [transcribe] or [cancel]. */
    fun prepare(done: (Prepared?) -> Unit) = call("prepare", null) { reply ->
        done(
            reply?.let {
                Prepared(
                    ready = it["ready"] == true,
                    message = it["message"] as? String,
                    words = (it["words"] as? Map<*, *>).orEmpty().entries
                        .mapNotNull { (key, value) -> if (key is String && value is String) key to value else null }
                        .toMap(),
                )
            },
        )
    }

    /** 16 kHz mono 16-bit little-endian PCM in; the text out, punctuated. */
    fun transcribe(pcm: ByteArray, done: (Heard) -> Unit) = call("transcribe", pcm) { reply ->
        done(Heard(reply?.get("text") as? String, reply?.get("error") as? String))
    }

    /** Nothing is coming after all: Hohe may be let go. */
    fun cancel() = call("cancel", null) {}

    private fun call(method: String, arguments: Any?, tries: Int = 0, done: (Map<*, *>?) -> Unit) =
        NotaEngine.obtainAsync(context) { engine -> send(engine, method, arguments, tries, done) }

    private fun send(engine: FlutterEngine, method: String, arguments: Any?, tries: Int, done: (Map<*, *>?) -> Unit) {
        MethodChannel(engine.dartExecutor.binaryMessenger, CHANNEL).invokeMethod(
            method,
            arguments,
            object : MethodChannel.Result {
                override fun success(result: Any?) = done(result as? Map<*, *>)

                override fun error(code: String, message: String?, details: Any?) = done(null)

                override fun notImplemented() {
                    if (tries < MAX_TRIES) {
                        main.postDelayed({ call(method, arguments, tries + 1, done) }, RETRY_MS)
                    } else {
                        done(null)
                    }
                }
            },
        )
    }

    private companion object {
        const val CHANNEL = "nota/floating_mic"

        /** Dart's `main()` sets up the notes and the models first: give it up to 15 s. */
        const val MAX_TRIES = 75
        const val RETRY_MS = 200L
    }
}
