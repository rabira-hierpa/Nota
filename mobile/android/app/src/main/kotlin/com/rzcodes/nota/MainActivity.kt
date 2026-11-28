package com.rzcodes.nota

import android.content.Context
import android.view.WindowManager
import com.rzcodes.nota.floatingmic.FloatingMicService
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    /** The engine the floating mic may already have started (NotaEngine). */
    override fun provideFlutterEngine(context: Context): FlutterEngine = NotaEngine.obtain(context)

    /** Kept while the floating mic is on, so its next dictation finds Nota running. */
    override fun shouldDestroyEngineWithHost(): Boolean = !FloatingMicService.isEnabled(this)

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // What Dart asks of Android itself (lib/core/device.dart).
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, DEVICE_CHANNEL).setMethodCallHandler { call, result ->
            when (call.method) {
                "keepScreenOn" -> {
                    if (call.arguments == true) {
                        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    } else {
                        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    }
                    result.success(null)
                }
                // res/xml's backup rules already keep everything out of cloud backups.
                "excludeFromBackup" -> result.success(null)
                // The audio plugins give up audio focus themselves.
                "releaseAudio" -> result.success(null)
                else -> result.notImplemented()
            }
        }
    }

    /** The engine may outlive this screen: it mustn't keep reaching for a window that is gone. */
    override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, DEVICE_CHANNEL).setMethodCallHandler(null)
        super.cleanUpFlutterEngine(flutterEngine)
    }

    private companion object {
        const val DEVICE_CHANNEL = "nota/device"
    }
}
