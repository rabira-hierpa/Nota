package com.rzcodes.nota.floatingmic

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import com.rzcodes.nota.R
import java.io.ByteArrayOutputStream
import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.max

/**
 * The microphone for the floating mic, as a foreground service: Android lets
 * an app hear the microphone from behind another app only that way, with a
 * notification saying so. Started from a tap on the bubble (Nota is then on
 * screen, which Android requires), it records 16 kHz mono 16-bit PCM, the
 * format Hohe takes, with the phone's own voice processing off. It stays in
 * the foreground while the words are transcribed, so Android keeps Nota
 * running, until [release].
 */
class MicService : Service() {
    /** What the bubble hears from the microphone, on the main thread. */
    interface Listener {
        fun started()

        /** 0 (a quiet room or less) to 1 (as loud as it gets). */
        fun level(level: Float)

        fun failed()

        /** The longest recording Nota takes: stop and transcribe. */
        fun full()
    }

    private val main = Handler(Looper.getMainLooper())
    private var recorder: AudioRecord? = null
    private var reader: Thread? = null
    private var heard: ByteArrayOutputStream? = null

    @Volatile
    private var recording = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        running = this
        // Always first: a service started this way that doesn't go to the foreground is ended by Android.
        try {
            goForeground(R.string.floating_mic_listening)
        } catch (e: RuntimeException) {
            // Android refused (not started from the bubble?): the microphone will tell.
            Log.w(TAG, "No foreground for the microphone", e)
        }
        if (!wanted) {
            stopNow()
        } else if (recorder == null) {
            startRecording()
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        stopRecording()
        if (running === this) running = null
        super.onDestroy()
    }

    private fun goForeground(text: Int) {
        val manager = getSystemService(NotificationManager::class.java)
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(NOTIFICATION_CHANNEL, getString(R.string.floating_mic_channel), NotificationManager.IMPORTANCE_LOW),
            )
            Notification.Builder(this, NOTIFICATION_CHANNEL)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        val notification = builder
            .setSmallIcon(R.drawable.ic_floating_mic)
            .setContentTitle(getString(text))
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun startRecording() {
        val minimum = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val record = try {
            AudioRecord(
                MediaRecorder.AudioSource.VOICE_RECOGNITION,
                RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                max(minimum, CHUNK_SAMPLES * 4),
            )
        } catch (e: SecurityException) {
            null
        } catch (e: IllegalArgumentException) {
            null
        }
        if (record == null || record.state != AudioRecord.STATE_INITIALIZED) {
            record?.release()
            failed()
            return
        }
        try {
            record.startRecording()
        } catch (e: IllegalStateException) {
            record.release()
            failed()
            return
        }
        val audio = ByteArrayOutputStream()
        recorder = record
        heard = audio
        recording = true
        reader = Thread({ read(record, audio) }, "nota-floating-mic").apply { start() }
        main.post { listener?.started() }
    }

    /** On its own thread: reads until stopped, keeping the PCM and reporting how loud it is. */
    private fun read(record: AudioRecord, audio: ByteArrayOutputStream) {
        val chunk = ShortArray(CHUNK_SAMPLES)
        val bytes = ByteArray(CHUNK_SAMPLES * 2)
        while (recording) {
            val count = record.read(chunk, 0, CHUNK_SAMPLES)
            if (count < 0) break
            var peak = 0
            for (index in 0 until count) {
                val sample = chunk[index].toInt()
                peak = max(peak, abs(sample))
                bytes[index * 2] = (sample and BYTE_MASK).toByte()
                bytes[index * 2 + 1] = ((sample shr BITS_PER_BYTE) and BYTE_MASK).toByte()
            }
            val full = synchronized(audio) {
                audio.write(bytes, 0, count * 2)
                audio.size() >= MAX_BYTES
            }
            main.post {
                listener?.level(levelOf(peak))
                if (full) listener?.full()
            }
            if (full) break
        }
    }

    /** Stops the microphone; what it heard, if it was recording. */
    private fun stopRecording(): ByteArray? {
        val record = recorder ?: return null
        recording = false
        try {
            reader?.join(JOIN_MS)
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
        }
        try {
            record.stop()
        } catch (e: IllegalStateException) {
            // Never started properly: nothing to stop.
        }
        record.release()
        recorder = null
        reader = null
        val audio = heard
        heard = null
        return audio?.let { synchronized(it) { it.toByteArray() } }
    }

    private fun failed() {
        main.post { listener?.failed() }
        stopNow()
    }

    private fun stopNow() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stopSelf()
    }

    companion object {
        private const val TAG = "NotaMic"
        private const val NOTIFICATION_CHANNEL = "floating_mic"
        private const val NOTIFICATION_ID = 41
        private const val RATE = 16_000

        /** A tenth of a second at a time, for the level meter. */
        private const val CHUNK_SAMPLES = RATE / 10

        /** Five minutes, as much as one go at the floating mic takes. */
        private const val MAX_BYTES = RATE * 2 * 60 * 5
        private const val JOIN_MS = 500L
        private const val BYTE_MASK = 0xFF
        private const val BITS_PER_BYTE = 8

        /** Below this the meter reads empty, as in the app (-60 dBFS). */
        private const val FLOOR_DB = -60.0
        private const val FULL_SCALE = 32_768.0

        private var listener: Listener? = null
        private var running: MicService? = null

        /** Whether the bubble still wants the microphone (it may let go before the service starts). */
        private var wanted = false

        fun levelOf(peak: Int): Float {
            if (peak <= 0) return 0f
            val db = 20 * log10(peak / FULL_SCALE)
            return ((db - FLOOR_DB) / -FLOOR_DB).coerceIn(0.0, 1.0).toFloat()
        }

        /** Starts listening; [listener] hears whether it did. */
        fun begin(context: Context, listener: Listener) {
            this.listener = listener
            wanted = true
            val intent = Intent(context, MicService::class.java)
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent)
                } else {
                    context.startService(intent)
                }
            } catch (e: RuntimeException) {
                Log.w(TAG, "The microphone service didn't start", e)
                wanted = false
                this.listener = null
                listener.failed()
            }
        }

        /** Stops listening and hands over what was heard (16-bit PCM); the service waits for [release]. */
        fun end(): ByteArray? {
            wanted = false
            return running?.stopRecording()
        }

        /** Says in the notification that the words are being written. */
        fun writing() {
            try {
                running?.goForeground(R.string.floating_mic_writing)
            } catch (e: RuntimeException) {
                Log.w(TAG, "The notification didn't change", e)
            }
        }

        /** Done with the microphone and the transcription: the service and its notification go. */
        fun release() {
            wanted = false
            listener = null
            running?.let {
                it.stopRecording()
                it.stopNow()
            }
        }
    }
}
