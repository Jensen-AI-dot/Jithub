package app.jithub.mobile

import android.os.Bundle
import android.view.ViewGroup
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
    override val handleBackNavigation: Boolean = true

    override fun onCreate(savedInstanceState: Bundle?) {
        val bars = SystemBarStyle.dark(0xff10141b.toInt())
        enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
        super.onCreate(savedInstanceState)
        WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = false
        window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(0xff10141b.toInt()))
    }

    override fun onWebViewCreate(webView: WebView) {
        webView.setBackgroundColor(0xff10141b.toInt())
        ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
            val visible = insets.getInsets(WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            (view.parent as? ViewGroup)?.setBackgroundColor(0xff10141b.toInt())
            val layout = view.layoutParams as? ViewGroup.MarginLayoutParams ?: return@setOnApplyWindowInsetsListener insets
            layout.setMargins(visible.left, visible.top, visible.right, visible.bottom)
            view.layoutParams = layout
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(webView)
    }
}
