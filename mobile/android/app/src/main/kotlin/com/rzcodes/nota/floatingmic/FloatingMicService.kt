package com.rzcodes.nota.floatingmic

import android.Manifest
import android.accessibilityservice.AccessibilityService
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.TextView
import com.rzcodes.nota.NotaEngine
import com.rzcodes.nota.R
import java.io.File
import kotlin.math.hypot

/**
 * The floating mic: a bubble over other apps whenever a text box is in use.
 * Tap it to start and tap again to stop, or hold it while speaking and let
 * go, as with fn on the Mac. The recording goes to Nota's own Hohe
 * ([SpeechBridge]); the words are typed into the text box at its cursor, or
 * left on the clipboard when the app won't take them.
 *
 * Accessibility serves exactly that: knowing which text box has focus, and
 * typing into it. Nothing else on screen is read, and nothing leaves the phone.
 */
class FloatingMicService : AccessibilityService(), MicService.Listener {
    private enum class Phase { IDLE, STARTING, LISTENING, TRANSCRIBING, SHOWING }

    private val main = Handler(Looper.getMainLooper())
    private lateinit var windows: WindowManager
    private lateinit var prefs: SharedPreferences
    private lateinit var speech: SpeechBridge
    private var bubble: BubbleView? = null
    private val params = WindowManager.LayoutParams(
        WindowManager.LayoutParams.WRAP_CONTENT,
        WindowManager.LayoutParams.WRAP_CONTENT,
        WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
        PixelFormat.TRANSLUCENT,
    ).apply { gravity = Gravity.TOP or Gravity.START }

    /** A line beside the bubble saying what happened. Not a toast: Android hides those while Nota's notifications are off. */
    private var note: TextView? = null
    private val noteParams = WindowManager.LayoutParams(
        WindowManager.LayoutParams.WRAP_CONTENT,
        WindowManager.LayoutParams.WRAP_CONTENT,
        WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
            WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
        PixelFormat.TRANSLUCENT,
    )

    private var phase = Phase.IDLE

    /** Counts transcriptions, so that one given up on (a tap while writing) is dropped when it comes. */
    private var transcription = 0

    /** Listening while the bubble is held down (let go to stop), rather than until the next tap. */
    private var held = false
    private var stopWhenStarted = false

    /** Whether a text box (not a password) has focus in another app. */
    private var typing = false

    /** The text box the words are for, as it was when listening began. */
    private var target: AccessibilityNodeInfo? = null

    /** The bubble's words in the app's language; Android's own until Dart sends them. */
    private var words = emptyMap<String, String>()

    private val checkFocus = Runnable {
        typing = focusedTextBox() != null
        showOrHide()
    }
    private val backToIdle = Runnable { idle() }
    private val hideNote = Runnable { note?.visibility = View.GONE }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        windows = getSystemService(WINDOW_SERVICE) as WindowManager
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        speech = SpeechBridge(this)
        val view = BubbleView(this).apply {
            visibility = View.GONE
            contentDescription = getString(R.string.floating_mic_bubble)
            setOnTouchListener(Touch())
            setOnClickListener { tap() }
        }
        bubble = view
        params.y = prefs.getInt(KEY_Y, resources.displayMetrics.heightPixels / 3)
        params.x = edgeX(prefs.getBoolean(KEY_LEFT, false))
        windows.addView(view, params)
        val density = resources.displayMetrics.density
        val line = TextView(this).apply {
            visibility = View.GONE
            setTextColor(NOTE_TEXT)
            textSize = NOTE_TEXT_SP
            maxWidth = (resources.displayMetrics.widthPixels * NOTE_MAX_WIDTH).toInt()
            val padX = (NOTE_PAD_X_DP * density).toInt()
            val padY = (NOTE_PAD_Y_DP * density).toInt()
            setPadding(padX, padY, padX, padY)
            background = GradientDrawable().apply {
                cornerRadius = NOTE_RADIUS_DP * density
                setColor(NOTE_BACKGROUND)
            }
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        note = line
        windows.addView(line, noteParams)
        main.post(checkFocus)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        main.removeCallbacks(checkFocus)
        main.postDelayed(checkFocus, CHECK_DELAY_MS)
    }

    override fun onInterrupt() = Unit

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        // Turned: keep the bubble on its side of the screen.
        moveTo(edgeX(params.x < resources.displayMetrics.widthPixels / 2), params.y)
    }

    override fun onUnbind(intent: Intent?): Boolean {
        tearDown()
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        tearDown()
        super.onDestroy()
    }

    private fun tearDown() {
        if (instance === this) instance = null
        main.removeCallbacksAndMessages(null)
        if (phase == Phase.STARTING || phase == Phase.LISTENING) {
            MicService.release()
            speech.cancel()
        }
        phase = Phase.IDLE
        for (view in listOfNotNull(bubble, note)) {
            try {
                windows.removeView(view)
            } catch (e: IllegalArgumentException) {
                // Never added, or already gone.
            }
        }
        bubble = null
        note = null
    }

    // The bubble.

    private fun tap() {
        when (phase) {
            Phase.IDLE, Phase.SHOWING -> start(holding = false)
            Phase.STARTING, Phase.LISTENING -> stop()
            Phase.TRANSCRIBING -> giveUp()
        }
    }

    /** Down long enough to be a hold: listen until let go. */
    private fun holdStart() {
        if (phase == Phase.IDLE || phase == Phase.SHOWING) start(holding = true)
    }

    /** Let go after [holdStart]: a short press keeps listening (a tap), a long one stops. */
    private fun holdEnd(pressedMs: Long) {
        if (!held) return
        if (pressedMs < TAP_MS) {
            held = false
        } else {
            stop()
        }
    }

    private fun start(holding: Boolean) {
        main.removeCallbacks(backToIdle)
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            problem(getString(R.string.floating_mic_needs_microphone))
            return
        }
        target = focusedTextBox()
        phase = Phase.STARTING
        held = holding
        stopWhenStarted = false
        show(BubbleView.State.LISTENING)
        speech.prepare { prepared ->
            prepared?.words?.let { if (it.isNotEmpty()) words = it }
            if (prepared != null && !prepared.ready && (phase == Phase.STARTING || phase == Phase.LISTENING)) {
                MicService.release()
                problem(prepared.message ?: getString(R.string.floating_mic_failed))
            }
        }
        MicService.begin(this, this)
    }

    private fun stop() {
        when (phase) {
            Phase.STARTING -> {
                stopWhenStarted = true
                return
            }
            Phase.LISTENING -> Unit
            else -> return
        }
        val audio = MicService.end()
        if (audio == null || audio.size < SHORTEST_BYTES) {
            // A slip of the finger: nothing to write.
            MicService.release()
            speech.cancel()
            idle()
            return
        }
        MicService.writing()
        transcribe(audio)
    }

    private fun transcribe(audio: ByteArray) {
        phase = Phase.TRANSCRIBING
        show(BubbleView.State.WORKING)
        val mine = ++transcription
        speech.transcribe(audio) { heard ->
            if (mine != transcription) return@transcribe
            MicService.release()
            val text = heard.text
            when {
                text != null -> written(text)
                else -> problem(heard.error ?: getString(R.string.floating_mic_failed))
            }
        }
    }

    /** A tap while writing (a slow phone): stop waiting; the words, when they come, are dropped. */
    private fun giveUp() {
        transcription++
        MicService.release()
        idle()
    }

    private fun written(text: String) {
        if (!insert(text)) say(words["copied"] ?: getString(R.string.floating_mic_copied))
        phase = Phase.SHOWING
        show(BubbleView.State.DONE)
        main.postDelayed(backToIdle, DONE_SHOWN_MS)
    }

    private fun problem(message: String) {
        say(message)
        phase = Phase.SHOWING
        show(BubbleView.State.PROBLEM)
        main.postDelayed(backToIdle, PROBLEM_SHOWN_MS)
    }

    private fun idle() {
        phase = Phase.IDLE
        held = false
        target = null
        bubble?.state = BubbleView.State.IDLE
        showOrHide()
    }

    private fun show(state: BubbleView.State) {
        bubble?.state = state
        showOrHide()
    }

    private fun showOrHide() {
        val shown = typing || phase != Phase.IDLE
        // A text box has focus: load Flutter now, off the main thread, so a tap finds it ready.
        if (shown) NotaEngine.warmUp(this)
        bubble?.visibility = if (shown) View.VISIBLE else View.GONE
    }

    /** Shows [message] beside the bubble for a few seconds. */
    private fun say(message: String) {
        val line = note ?: return
        val view = bubble ?: return
        val width = resources.displayMetrics.widthPixels
        val left = params.x + view.side / 2 < width / 2
        val below = params.y + view.side
        noteParams.gravity = Gravity.TOP or (if (left) Gravity.START else Gravity.END)
        noteParams.x = view.side / 4
        // Under the bubble, or over it when the bubble is low on the screen.
        val noteRoom = (NOTE_ROOM_DP * resources.displayMetrics.density).toInt()
        noteParams.y = if (below + noteRoom < resources.displayMetrics.heightPixels) below else maxOf(0, params.y - noteRoom)
        line.text = message
        line.visibility = View.VISIBLE
        windows.updateViewLayout(line, noteParams)
        main.removeCallbacks(hideNote)
        main.postDelayed(hideNote, NOTE_SHOWN_MS)
    }

    // MicService.Listener

    override fun started() {
        if (phase != Phase.STARTING) return
        phase = Phase.LISTENING
        if (stopWhenStarted) stop()
    }

    override fun level(level: Float) {
        if (phase == Phase.LISTENING) bubble?.level = level
    }

    override fun failed() {
        if (phase != Phase.STARTING && phase != Phase.LISTENING) return
        speech.cancel()
        problem(getString(R.string.floating_mic_no_microphone))
    }

    override fun full() = stop()

    // The text box.

    private fun focusedTextBox(): AccessibilityNodeInfo? {
        val node = try {
            findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        } catch (e: RuntimeException) {
            null
        } ?: return null
        return node.takeIf { it.isEditable && !it.isPassword && it.packageName?.toString() != packageName }
    }

    /** Types [text] at the cursor of the text box in use; false when it is only on the clipboard. */
    private fun insert(text: String): Boolean {
        val node = focusedTextBox() ?: target?.takeIf { it.refresh() && it.isEditable }
        if (node != null && typeInto(node, text)) return true
        val clipboard = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText(getString(R.string.floating_mic_label), text))
        return node != null && node.performAction(AccessibilityNodeInfo.ACTION_PASTE)
    }

    private fun typeInto(node: AccessibilityNodeInfo, text: String): Boolean {
        val showingHint = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && node.isShowingHintText
        val current = if (showingHint) "" else node.text?.toString().orEmpty()
        val result = splice(current, node.textSelectionStart, node.textSelectionEnd, text)
        val setText = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, result.text)
        }
        if (!node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, setText)) return false
        val cursor = Bundle().apply {
            putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, result.cursor)
            putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, result.cursor)
        }
        node.performAction(AccessibilityNodeInfo.ACTION_SET_SELECTION, cursor)
        return true
    }

    // Moving the bubble.

    private fun edgeX(left: Boolean): Int =
        if (left) 0 else resources.displayMetrics.widthPixels - (bubble?.side ?: 0)

    private fun moveTo(x: Int, y: Int) {
        val view = bubble ?: return
        params.x = x
        params.y = y.coerceIn(0, maxOf(0, resources.displayMetrics.heightPixels - view.side))
        windows.updateViewLayout(view, params)
    }

    /** Dropped after a drag: to the nearer side, remembered for next time. */
    private fun settle() {
        val view = bubble ?: return
        val left = params.x + view.side / 2 < resources.displayMetrics.widthPixels / 2
        moveTo(edgeX(left), params.y)
        prefs.edit().putBoolean(KEY_LEFT, left).putInt(KEY_Y, params.y).apply()
    }

    /** A tap, a hold, or a drag. */
    private inner class Touch : View.OnTouchListener {
        private val slop = ViewConfiguration.get(this@FloatingMicService).scaledTouchSlop
        private var downX = 0f
        private var downY = 0f
        private var startX = 0
        private var startY = 0
        private var downAt = 0L
        private var dragging = false
        private var holding = false
        private val hold = Runnable {
            holding = true
            holdStart()
        }

        override fun onTouch(view: View, event: MotionEvent): Boolean {
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> down(event)
                MotionEvent.ACTION_MOVE -> move(event)
                MotionEvent.ACTION_UP -> up(view, clicked = true)
                MotionEvent.ACTION_CANCEL -> up(view, clicked = false)
            }
            return true
        }

        private fun down(event: MotionEvent) {
            downX = event.rawX
            downY = event.rawY
            startX = params.x
            startY = params.y
            downAt = event.eventTime
            dragging = false
            holding = false
            // Only from rest: once listening, a touch is the tap that stops.
            if (phase == Phase.IDLE || phase == Phase.SHOWING) main.postDelayed(hold, HOLD_DELAY_MS)
        }

        private fun move(event: MotionEvent) {
            if (!holding && !dragging && hypot(event.rawX - downX, event.rawY - downY) > slop) {
                dragging = true
                main.removeCallbacks(hold)
            }
            if (dragging) moveTo(startX + (event.rawX - downX).toInt(), startY + (event.rawY - downY).toInt())
        }

        private fun up(view: View, clicked: Boolean) {
            main.removeCallbacks(hold)
            when {
                dragging -> settle()
                holding -> holdEnd(android.os.SystemClock.uptimeMillis() - downAt)
                clicked -> view.performClick()
            }
        }
    }

    /** For the debug build's test hook: dictation from a 16 kHz WAV file instead of the microphone. */
    fun dictateFile(file: File) {
        if (phase != Phase.IDLE) return
        val bytes = file.readBytes()
        if (bytes.size <= WAV_HEADER_BYTES) return
        target = focusedTextBox()
        speech.prepare { prepared -> prepared?.words?.let { if (it.isNotEmpty()) words = it } }
        transcribe(bytes.copyOfRange(WAV_HEADER_BYTES, bytes.size))
    }

    companion object {
        /** The running service, for Settings (turning it off) and the debug hook. */
        @Volatile
        var instance: FloatingMicService? = null
            private set

        private const val PREFS = "floating_mic"
        private const val KEY_LEFT = "left"
        private const val KEY_Y = "y"

        /** Focus settles after a burst of events; look once it has. */
        private const val CHECK_DELAY_MS = 120L

        /** Held this long without moving, a press starts listening until it is let go. */
        private const val HOLD_DELAY_MS = 150L

        /** Let go sooner than this after the hold began, it was a tap: keep listening. */
        private const val TAP_MS = 500L
        private const val DONE_SHOWN_MS = 900L
        private const val PROBLEM_SHOWN_MS = 2_500L

        /** Less than 0.3 s of audio (16 kHz, 2 bytes a sample) is a slip, not speech. */
        private const val SHORTEST_BYTES = 16_000 * 2 * 3 / 10
        private const val WAV_HEADER_BYTES = 44

        private const val NOTE_SHOWN_MS = 4_000L
        private const val NOTE_TEXT_SP = 14f
        private const val NOTE_MAX_WIDTH = 0.72
        private const val NOTE_PAD_X_DP = 14
        private const val NOTE_PAD_Y_DP = 9
        private const val NOTE_RADIUS_DP = 14f

        /** About two lines of the note, to decide whether it fits under the bubble. */
        private const val NOTE_ROOM_DP = 72
        private const val NOTE_TEXT = 0xFFFFFFFF.toInt()
        private const val NOTE_BACKGROUND = 0xF01D2A21.toInt()

        /** Whether the person has the floating mic on in Accessibility settings. */
        fun isEnabled(context: Context): Boolean {
            val enabled = Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES)
                ?: return false
            val me = ComponentName(context, FloatingMicService::class.java)
            return enabled.split(':').any { ComponentName.unflattenFromString(it) == me }
        }

        /** Turns the floating mic off, as if from Accessibility settings; false when it isn't running. */
        fun turnOff(): Boolean {
            val service = instance ?: return false
            service.disableSelf()
            return true
        }
    }
}
