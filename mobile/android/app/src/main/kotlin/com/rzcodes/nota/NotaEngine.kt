package com.rzcodes.nota

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.rzcodes.nota.floatingmic.FloatingMicSettings
import io.flutter.FlutterInjector
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.embedding.engine.FlutterEngineCache
import io.flutter.embedding.engine.dart.DartExecutor

/**
 * Nota's one Flutter engine, shared by the app's screen (MainActivity) and the
 * floating mic, which transcribes over other apps with no screen of Nota's
 * open. Whoever needs it first starts it, running the app's `main()`; the
 * screen attaches to it later. Speech, the models and the notes so live in one
 * place, and Hohe is never loaded twice.
 */
object NotaEngine {
    private const val ID = "nota"

    /**
     * Loads Flutter itself (its library and the app's compiled Dart) off the
     * main thread, so that [obtainAsync] later finds it ready. Starts no Dart.
     */
    fun warmUp(context: Context) {
        FlutterInjector.instance().flutterLoader().startInitialization(context.applicationContext)
    }

    /**
     * The running engine, given once Flutter has loaded off the main thread:
     * from a cold start, [obtain] alone holds the main thread for seconds.
     * Main thread only, and [done] runs on it.
     */
    fun obtainAsync(context: Context, done: (FlutterEngine) -> Unit) {
        FlutterEngineCache.getInstance().get(ID)?.let { return done(it) }
        val app = context.applicationContext
        val loader = FlutterInjector.instance().flutterLoader()
        loader.startInitialization(app)
        loader.ensureInitializationCompleteAsync(app, null, Handler(Looper.getMainLooper())) { done(obtain(app)) }
    }

    /** The running engine, started if there is none. Main thread only. */
    fun obtain(context: Context): FlutterEngine {
        FlutterEngineCache.getInstance().get(ID)?.let { return it }
        val app = context.applicationContext
        val engine = FlutterEngine(app)
        FloatingMicSettings.register(app, engine)
        engine.addEngineLifecycleListener(object : FlutterEngine.EngineLifecycleListener {
            override fun onPreEngineRestart() = Unit

            override fun onEngineWillDestroy() {
                FlutterEngineCache.getInstance().remove(ID)
            }
        })
        engine.dartExecutor.executeDartEntrypoint(DartExecutor.DartEntrypoint.createDefault())
        FlutterEngineCache.getInstance().put(ID, engine)
        return engine
    }
}
