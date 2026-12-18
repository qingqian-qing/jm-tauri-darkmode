package jm.qian

import android.app.Activity
import android.content.pm.ActivityInfo
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.ScaleGestureDetector
import android.view.View
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.media3.common.AudioAttributes
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import android.widget.TextView
import okhttp3.OkHttpClient
import java.net.InetSocketAddress
import java.net.Proxy
import java.util.concurrent.TimeUnit
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.hls.HlsMediaSource
import androidx.media3.ui.PlayerView

/** A single TextureView and decoder survive both rotation and inline/fullscreen changes. */
@UnstableApi
internal class AcfanPlayback(
  private val activity: Activity,
  val id: Int,
  private val immersive: (Boolean) -> Unit,
  private val fail: (String) -> Unit,
) : Player.Listener {
  private val host = activity.findViewById<FrameLayout>(android.R.id.content)
  private val view = activity.layoutInflater.inflate(R.layout.acfan_player, host, false) as PlayerView
  private val handler = Handler(Looper.getMainLooper())
  private val player = ExoPlayer.Builder(activity, DefaultRenderersFactory(activity).setEnableDecoderFallback(true)).build()
  private var inline = FrameLayout.LayoutParams(1, 1)
  private var full = false
  private var closed = false
  private val originalOrientation = activity.requestedOrientation
  private var rendered = false
  private val timeout = Runnable { error(if (rendered) "分片缓冲超时，请换线路" else "首帧加载超时，请重试或换线路") }

  fun start(url: String, proxy: String, title: String) {
    val uri = Uri.parse(url)
    val hostName = uri.host.orEmpty().lowercase()
    require(uri.scheme == "https" && uri.userInfo == null && uri.path == "/api/v2/m3u8/play" &&
      (hostName.endsWith(".work") || hostName.endsWith(".acfan.com") || hostName == "acfan.com"))
    val client = OkHttpClient.Builder()
      .connectTimeout(8, TimeUnit.SECONDS).readTimeout(12, TimeUnit.SECONDS)
      .followSslRedirects(false)
    if (proxy.isNotBlank()) {
      val endpoint = Uri.parse(proxy)
      val type = when (endpoint.scheme?.lowercase()) {
        "http" -> Proxy.Type.HTTP
        "socks5", "socks5h" -> Proxy.Type.SOCKS
        else -> throw IllegalArgumentException()
      }
      require(endpoint.userInfo == null && endpoint.port in 1..65535)
      val address = InetSocketAddress.createUnresolved(requireNotNull(endpoint.host), endpoint.port)
      client.proxy(Proxy(type, address))
    }
    val http = OkHttpDataSource.Factory(client.build())
      .setUserAgent(WebSettings.getDefaultUserAgent(activity))
      .setDefaultRequestProperties(mapOf("Referer" to "https://${uri.authority}/"))
    // Signed endpoints don't end in .m3u8. Force the HLS parser, including AES-128 keys.
    val item = MediaItem.Builder().setUri(uri).setMimeType(MimeTypes.APPLICATION_M3U8).build()
    view.visibility = View.INVISIBLE
    host.addView(view, inline)
    view.player = player
    view.findViewById<TextView>(R.id.video_title).text = title
    val speed = view.findViewById<TextView>(R.id.video_speed)
    val speeds = floatArrayOf(1f, 1.25f, 1.5f, 2f, 0.5f, 0.75f)
    var speedIndex = 0
    speed.setOnClickListener {
      speedIndex = (speedIndex + 1) % speeds.size
      player.setPlaybackSpeed(speeds[speedIndex])
      speed.text = speeds[speedIndex].toString().removeSuffix(".0") + "×"
      view.showController()
    }
    view.setFullscreenButtonClickListener { enabled -> setFullscreen(enabled) }
    val scale = ScaleGestureDetector(activity, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
      override fun onScale(detector: ScaleGestureDetector): Boolean {
        val texture = view.videoSurfaceView ?: return false
        texture.scaleX = (texture.scaleX * detector.scaleFactor).coerceIn(1f, 2.5f)
        texture.scaleY = texture.scaleX
        return true
      }
    })
    view.setOnTouchListener { _, event ->
      scale.onTouchEvent(event)
      event.pointerCount > 1
    }
    player.setAudioAttributes(AudioAttributes.DEFAULT, true)
    player.setHandleAudioBecomingNoisy(true)
    player.addListener(this)
    player.setMediaSource(HlsMediaSource.Factory(http).createMediaSource(item))
    player.prepare()
    player.play()
    armTimeout()
  }

  fun position(web: WebView, x: Int, y: Int, width: Int, height: Int) {
    val origin = IntArray(2)
    val parent = IntArray(2)
    web.getLocationInWindow(origin)
    host.getLocationInWindow(parent)
    inline = FrameLayout.LayoutParams(width.coerceAtLeast(1), height.coerceAtLeast(1)).apply {
      leftMargin = origin[0] - parent[0] + x
      topMargin = origin[1] - parent[1] + y
    }
    if (!full) showInline()
  }

  private fun showInline() {
    view.layoutParams = inline
    view.visibility = if (inline.width > 1 && inline.height > 1) View.VISIBLE else View.INVISIBLE
  }

  private fun setFullscreen(enabled: Boolean) {
    if (full == enabled) return
    full = enabled
    view.videoSurfaceView?.apply { scaleX = 1f; scaleY = 1f }
    view.setFullscreenButtonState(enabled)
    if (enabled) view.layoutParams = FrameLayout.LayoutParams(-1, -1) else showInline()
    immersive(enabled)
    activity.requestedOrientation = if (enabled) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE else originalOrientation
  }

  fun exitFullscreen(): Boolean {
    if (!full) return false
    setFullscreen(false)
    return true
  }

  private fun armTimeout() {
    handler.removeCallbacks(timeout)
    if (player.playWhenReady && (!rendered || player.playbackState == Player.STATE_BUFFERING)) {
      handler.postDelayed(timeout, 25000)
    }
  }

  override fun onRenderedFirstFrame() {
    rendered = true
    armTimeout()
  }

  override fun onPlaybackStateChanged(playbackState: Int) = armTimeout()
  override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) = armTimeout()
  override fun onIsPlayingChanged(isPlaying: Boolean) { view.keepScreenOn = isPlaying }

  override fun onPlayerError(error: PlaybackException) {
    val http = generateSequence<Throwable>(error) { it.cause }
      .filterIsInstance<HttpDataSource.InvalidResponseCodeException>().firstOrNull()
    val stage = if (rendered) "视频分片" else "播放清单或首段"
    this.error(when (http?.responseCode) {
      401, 403 -> "播放授权失效，请重新获取地址"
      null -> "$stage：${error.errorCodeName}"
      else -> "$stage：HTTP ${http.responseCode}"
    })
  }

  private fun error(message: String) {
    handler.post { if (!closed) fail(message) }
  }

  fun pause() { player.pause() }

  fun release() {
    closed = true
    handler.removeCallbacksAndMessages(null)
    exitFullscreen()
    player.removeListener(this)
    view.player = null
    host.removeView(view)
    player.release()
  }
}
