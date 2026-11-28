package com.rzcodes.nota.floatingmic

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/**
 * What Nota's Settings screen asks about the floating mic
 * (lib/features/speech/floating_mic/floating_mic_settings.dart): whether it
 * is on, and the system screens that turn it on. Android lets only the
 * person switch an accessibility service on; Nota can switch its own off.
 */
object FloatingMicSettings {
    private const val CHANNEL = "nota/floating_mic/settings"

    /** Settings' own extras for scrolling to, and highlighting, one entry. */
    private const val FRAGMENT_ARGS_KEY = ":settings:fragment_args_key"
    private const val SHOW_FRAGMENT_ARGS = ":settings:show_fragment_args"

    fun register(context: Context, engine: FlutterEngine) {
        MethodChannel(engine.dartExecutor.binaryMessenger, CHANNEL).setMethodCallHandler { call, result ->
            when (call.method) {
                "isOn" -> result.success(FloatingMicService.isEnabled(context))
                "openAccessibilitySettings" -> result.success(open(context, accessibilitySettings(context)))
                "openAppInfo" -> result.success(
                    open(
                        context,
                        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)),
                    ),
                )
                "turnOff" -> result.success(FloatingMicService.turnOff())
                else -> result.notImplemented()
            }
        }
    }

    private fun accessibilitySettings(context: Context): Intent {
        val component = ComponentName(context, FloatingMicService::class.java).flattenToString()
        return Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
            .putExtra(FRAGMENT_ARGS_KEY, component)
            .putExtra(SHOW_FRAGMENT_ARGS, Bundle().apply { putString(FRAGMENT_ARGS_KEY, component) })
    }

    private fun open(context: Context, intent: Intent): Boolean = try {
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    } catch (e: android.content.ActivityNotFoundException) {
        false
    }
}
