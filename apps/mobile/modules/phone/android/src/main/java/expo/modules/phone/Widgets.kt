package expo.modules.phone

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** What the app last knew, ready to show. The app works every coming day of the month out, so a widget is right after midnight too. */
object WidgetStore {
  private const val FILE = "financetask.widgets"
  private val ALL = listOf(TodayWidget::class.java, QuickWidget::class.java, BudgetWidget::class.java, TasksWidget::class.java, MonthWidget::class.java)

  fun save(context: Context, data: String?) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().apply { if (data == null) remove("data") else putString("data", data) }.apply()
    val manager = AppWidgetManager.getInstance(context) ?: return
    for (widget in ALL) {
      val ids = manager.getAppWidgetIds(ComponentName(context, widget))
      if (ids.isNotEmpty()) context.sendBroadcast(Intent(context, widget).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids))
    }
  }

  fun read(context: Context): JSONObject? =
    try { context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString("data", null)?.let(::JSONObject) } catch (_: Exception) { null }
}

abstract class PhoneWidget(private val name: String, private val opens: String) : AppWidgetProvider() {
  /** Null: there is nothing for today, because the app hasn't been opened this month. */
  abstract fun fill(context: Context, data: JSONObject, day: JSONObject?): RemoteViews?

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val data = WidgetStore.read(context)
    val views = try {
      if (data == null) message(context, "Sign in to see this") else fill(context, data, today(data)) ?: message(context, if (data.optBoolean("setup")) "Set up your budget first" else "Open the app to refresh")
    } catch (_: Exception) { message(context, "Open the app to refresh") }
    views.setOnClickPendingIntent(R.id.phone_root, open(context, if (data == null) "home" else opens))
    for (id in ids) manager.updateAppWidget(id, views)
  }

  private fun today(data: JSONObject): JSONObject? {
    val format = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone(data.optString("zone", "Asia/Kolkata")) }
    return data.optJSONObject("days")?.optJSONObject(format.format(Date()))
  }

  private fun message(context: Context, text: String) = RemoteViews(context.packageName, R.layout.phone_message).apply {
    setTextViewText(R.id.phone_title, name)
    setTextViewText(R.id.phone_text, text)
  }

  /** Opens a page or a form in the app. Nothing is ever saved from a widget. */
  protected fun open(context: Context, path: String): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("financetask://$path")).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(context, path.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  protected fun ring(context: Context, part: Double, color: Int, label: String? = null): Bitmap {
    val size = 252
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = size * 0.11f; strokeCap = Paint.Cap.ROUND }
    val box = RectF(size * 0.08f, size * 0.08f, size * 0.92f, size * 0.92f)
    paint.color = context.getColor(R.color.phone_track)
    canvas.drawArc(box, 0f, 360f, false, paint)
    paint.color = context.getColor(color)
    if (part > 0) canvas.drawArc(box, -90f, (360 * part.coerceAtMost(1.0)).toFloat(), false, paint)
    if (label != null) {
      val text = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = context.getColor(R.color.phone_text); textSize = size * 0.19f; textAlign = Paint.Align.CENTER; isFakeBoldText = true }
      canvas.drawText(label, size / 2f, size / 2f + text.textSize * 0.35f, text)
    }
    return bitmap
  }
}

class TodayWidget : PhoneWidget("Today", "home") {
  override fun fill(context: Context, data: JSONObject, day: JSONObject?): RemoteViews? {
    if (day == null) return null
    val over = day.getBoolean("over")
    return RemoteViews(context.packageName, R.layout.phone_today).apply {
      setTextViewText(R.id.phone_amount, day.getString("left"))
      setTextColor(R.id.phone_amount, context.getColor(if (over) R.color.phone_bad else R.color.phone_text))
      setTextViewText(R.id.phone_label, if (over) "over today" else "left today")
      setImageViewBitmap(R.id.phone_ring, ring(context, day.getDouble("part"), if (over) R.color.phone_bad else R.color.phone_primary))
    }
  }
}

class QuickWidget : PhoneWidget("Quick add", "home") {
  override fun fill(context: Context, data: JSONObject, day: JSONObject?) = RemoteViews(context.packageName, R.layout.phone_quick).apply {
    setOnClickPendingIntent(R.id.phone_expense, open(context, "add/expense"))
    setOnClickPendingIntent(R.id.phone_income, open(context, "add/income"))
    setOnClickPendingIntent(R.id.phone_task, open(context, "add/task"))
    setOnClickPendingIntent(R.id.phone_note, open(context, "add/note"))
  }
}

class BudgetWidget : PhoneWidget("Budget", "insights") {
  override fun fill(context: Context, data: JSONObject, day: JSONObject?): RemoteViews? {
    if (day == null) return null
    val part = day.getDouble("poolPart")
    val color = if (part >= 1) R.color.phone_bad else if (part >= 0.75) R.color.phone_warn else R.color.phone_primary
    return RemoteViews(context.packageName, R.layout.phone_budget).apply {
      setImageViewBitmap(R.id.phone_ring, ring(context, part, color, "${(part * 100).toInt()}%"))
      setTextViewText(R.id.phone_label, day.getString("poolLabel"))
      setTextViewText(R.id.phone_amount, day.getString("pool"))
      setTextViewText(R.id.phone_of, day.getString("poolOf"))
      setTextViewText(R.id.phone_note, day.getString("note"))
    }
  }
}

class TasksWidget : PhoneWidget("Tasks", "tasks") {
  override fun fill(context: Context, data: JSONObject, day: JSONObject?): RemoteViews {
    val tasks = data.getJSONArray("tasks")
    val rows = listOf(Triple(R.id.phone_row1, R.id.phone_task1, R.id.phone_due1), Triple(R.id.phone_row2, R.id.phone_task2, R.id.phone_due2), Triple(R.id.phone_row3, R.id.phone_task3, R.id.phone_due3))
    return RemoteViews(context.packageName, R.layout.phone_tasks).apply {
      rows.forEachIndexed { i, (row, title, due) ->
        val task = tasks.optJSONObject(i)
        setViewVisibility(row, if (task == null) View.GONE else View.VISIBLE)
        if (task != null) { setTextViewText(title, task.getString("title")); setTextViewText(due, task.getString("due")) }
      }
      setViewVisibility(R.id.phone_empty, if (tasks.length() == 0) View.VISIBLE else View.GONE)
      setOnClickPendingIntent(R.id.phone_add, open(context, "add/task"))
    }
  }
}

class MonthWidget : PhoneWidget("Month report", "insights") {
  override fun fill(context: Context, data: JSONObject, day: JSONObject?): RemoteViews? {
    val month = data.optJSONObject("month")
    if (day == null || month == null) return null
    return RemoteViews(context.packageName, R.layout.phone_month).apply {
      setTextViewText(R.id.phone_title, month.getString("title"))
      setTextViewText(R.id.phone_range, month.getString("range"))
      setTextViewText(R.id.phone_in, month.getString("income"))
      setTextViewText(R.id.phone_spent, month.getString("spent"))
      setTextViewText(R.id.phone_saved, month.getString("saved"))
      setImageViewBitmap(R.id.phone_bars, bars(context, month))
    }
  }

  private fun bars(context: Context, month: JSONObject): Bitmap {
    val heights = month.getJSONArray("bars")
    val over = month.getJSONArray("over")
    val width = 720
    val height = 240
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    val step = width.toFloat() / heights.length()
    for (i in 0 until heights.length()) {
      val h = heights.getDouble(i) // below 0: a day still to come
      paint.color = context.getColor(if (h < 0) R.color.phone_track else if (over.getBoolean(i)) R.color.phone_warn else R.color.phone_primary)
      val top = height - maxOf(6f, (h * height).toFloat())
      canvas.drawRoundRect(RectF(i * step + step * 0.14f, top, (i + 1) * step - step * 0.14f, height.toFloat()), 5f, 5f, paint)
    }
    return bitmap
  }
}
