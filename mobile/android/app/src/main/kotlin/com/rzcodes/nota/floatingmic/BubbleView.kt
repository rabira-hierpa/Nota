package com.rzcodes.nota.floatingmic

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.drawable.Drawable
import android.view.View
import android.view.animation.LinearInterpolator
import com.rzcodes.nota.R

/**
 * The floating mic's bubble: a round button in Nota's colours. Ink with a
 * microphone when idle; red with a ring that grows with the voice while
 * listening; green with a turning arc while the words are written; a check
 * once they are in; amber when something went wrong.
 */
class BubbleView(context: Context) : View(context) {
    enum class State { IDLE, LISTENING, WORKING, DONE, PROBLEM }

    private val density = resources.displayMetrics.density

    /** The view's side: the circle plus room for the voice ring and the shadow. */
    val side = dp(SIDE_DP)
    private val radius = dp(RADIUS_DP).toFloat()
    private val iconSize = dp(ICON_DP)
    private val mic: Drawable? = context.getDrawable(R.drawable.ic_floating_mic)
    private val check: Drawable? = context.getDrawable(R.drawable.ic_floating_check)

    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        setShadowLayer(dp(SHADOW_DP).toFloat(), 0f, dp(1).toFloat(), SHADOW)
    }
    private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val arc = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = dp(ARC_WIDTH_DP).toFloat()
        strokeCap = Paint.Cap.ROUND
        color = WHITE
    }
    private val mark = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = WHITE
        textAlign = Paint.Align.CENTER
        textSize = dp(MARK_TEXT_DP).toFloat()
        isFakeBoldText = true
    }
    private val arcBounds = RectF()
    private var turn = 0f
    private val spinner = ValueAnimator.ofFloat(0f, FULL_TURN).apply {
        duration = SPIN_MS
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener {
            turn = it.animatedValue as Float
            invalidate()
        }
    }

    var state = State.IDLE
        set(value) {
            if (field == value) return
            field = value
            if (value == State.WORKING) spinner.start() else spinner.cancel()
            if (value != State.LISTENING) level = 0f
            invalidate()
        }

    /** How loud the voice is, 0 to 1, while listening. */
    var level = 0f
        set(value) {
            field = value
            if (state == State.LISTENING) invalidate()
        }

    init {
        // The shadow needs a software layer; the view is small.
        setLayerType(LAYER_TYPE_SOFTWARE, null)
        isClickable = true
        isFocusable = false
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) = setMeasuredDimension(side, side)

    override fun onDetachedFromWindow() {
        spinner.cancel()
        super.onDetachedFromWindow()
    }

    override fun onDraw(canvas: Canvas) {
        val cx = width / 2f
        val cy = height / 2f
        if (state == State.LISTENING) {
            ring.color = RECORD_RING
            canvas.drawCircle(cx, cy, radius + dp(RING_BASE_DP) + level * dp(RING_GROW_DP), ring)
        }
        fill.color = when (state) {
            State.IDLE -> INK
            State.LISTENING -> RECORD
            State.WORKING, State.DONE -> ACCENT
            State.PROBLEM -> WARN
        }
        canvas.drawCircle(cx, cy, radius, fill)
        when (state) {
            State.IDLE, State.LISTENING -> drawIcon(canvas, mic, cx, cy)
            State.DONE -> drawIcon(canvas, check, cx, cy)
            State.WORKING -> {
                val inset = radius - dp(ARC_INSET_DP)
                arcBounds.set(cx - inset, cy - inset, cx + inset, cy + inset)
                canvas.drawArc(arcBounds, turn, ARC_SWEEP, false, arc)
            }
            State.PROBLEM -> canvas.drawText("!", cx, cy - (mark.descent() + mark.ascent()) / 2, mark)
        }
    }

    private fun drawIcon(canvas: Canvas, icon: Drawable?, cx: Float, cy: Float) {
        icon ?: return
        val half = iconSize / 2
        icon.setBounds((cx - half).toInt(), (cy - half).toInt(), (cx + half).toInt(), (cy + half).toInt())
        icon.draw(canvas)
    }

    private fun dp(value: Int): Int = (value * density + HALF).toInt()

    private companion object {
        const val SIDE_DP = 76
        const val RADIUS_DP = 26
        const val ICON_DP = 26
        const val SHADOW_DP = 4
        const val ARC_WIDTH_DP = 3
        const val ARC_INSET_DP = 9
        const val MARK_TEXT_DP = 24
        const val RING_BASE_DP = 2
        const val RING_GROW_DP = 9
        const val ARC_SWEEP = 100f
        const val FULL_TURN = 360f
        const val SPIN_MS = 900L
        const val HALF = 0.5f

        // Nota's palette (lib/app/theme.dart): ink, record red, accent green, warning amber.
        const val INK = 0xFF1D2A21.toInt()
        const val RECORD = 0xFFDC2626.toInt()
        const val RECORD_RING = 0x55DC2626
        const val ACCENT = 0xFF15803D.toInt()
        const val WARN = 0xFFA16207.toInt()
        const val WHITE = 0xFFFFFFFF.toInt()
        const val SHADOW = 0x55000000
    }
}
