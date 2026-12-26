package expo.modules.phone

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** What the app needs from Android itself: text shared from another app, and the home-screen widgets. */
class PhoneModule : Module() {
  private var waiting: String? = null

  /** Each shared text is handed over once. One from the recent-apps list was handled long ago. */
  private fun take(intent: Intent?): String? {
    if (intent?.action != Intent.ACTION_SEND || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
    val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
    intent.removeExtra(Intent.EXTRA_TEXT)
    return text?.trim()?.take(4000)?.ifEmpty { null }
  }

  override fun definition() = ModuleDefinition {
    Name("Phone")
    Events("onSharedText")

    Function("takeSharedText") {
      val text = waiting ?: take(appContext.currentActivity?.intent)
      waiting = null
      text
    }

    OnNewIntent { intent ->
      take(intent)?.let {
        waiting = it
        sendEvent("onSharedText", emptyMap<String, Any>())
      }
    }

    /** `data` null: signed out. */
    Function("setWidgets") { data: String? ->
      appContext.reactContext?.let { WidgetStore.save(it, data) }
    }
  }
}
