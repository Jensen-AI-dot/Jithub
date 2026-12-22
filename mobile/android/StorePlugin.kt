package app.jithub.mobile

import android.app.Activity
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.StatFs
import android.provider.Settings
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import javax.net.ssl.HttpsURLConnection

private fun JSONArray.objects() = (0 until length()).map { getJSONObject(it) }

@TauriPlugin
class StorePlugin(private val host: Activity) : Plugin(host) {
    private var browser: android.webkit.WebView? = null
    override fun load(webView: android.webkit.WebView) { browser = webView }
    private val ctx = host.applicationContext
    private val pm = ctx.packageManager
    private val dir = File(ctx.filesDir, "packages").apply { mkdirs() }
    private val catalog by lazy {
        val json = ctx.assets.open("catalog.json").bufferedReader().use { it.readText() }
        JSONArray(json).objects().associateBy { it.getString("id") }
    }
    private val db by lazy {
        ctx.openOrCreateDatabase("jithub.db", 0, null).apply {
            execSQL("CREATE TABLE IF NOT EXISTS state(k TEXT PRIMARY KEY,v TEXT NOT NULL)")
        }
    }
    private fun put(k: String, v: Any) {
        db.execSQL("INSERT OR REPLACE INTO state VALUES(?,?)", arrayOf(k, v.toString()))
    }
    private fun get(k: String) = db.rawQuery("SELECT v FROM state WHERE k=?", arrayOf(k)).use {
        if (it.moveToNext()) it.getString(0) else null
    }
    companion object {
        private val worker = Executors.newSingleThreadExecutor()
        private val pool = Executors.newFixedThreadPool(3)
        private val active = ConcurrentHashMap.newKeySet<String>()
        private val paused = ConcurrentHashMap.newKeySet<String>()
    }

    private fun installed(): JSONObject {
        val result = JSONObject()
        val downloads = jobs().objects().map { it.getString("id") }.toSet()
        for ((id, app) in catalog) {
            if (!app.getBoolean("curated") && id !in downloads) continue
            val info = try { pm.getPackageInfo(app.getString("pkg"), 0) }
                catch (_: android.content.pm.PackageManager.NameNotFoundException) { continue }
            result.put(id, JSONObject().put("version",info.versionName)
                .put("code", if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong())
                .put("updated",info.lastUpdateTime))
        }
        return result
    }

    private fun file(id: String) = File(dir, "$id.apk")
    private fun jobs(): JSONArray {
        val result = JSONArray()
        db.rawQuery("SELECT v FROM state WHERE k LIKE 'job:%' ORDER BY rowid DESC",null).use {
            while (it.moveToNext()) {
                val job = JSONObject(it.getString(0))
                val id = job.getString("id")
                val status = job.optString("status")
                if (id !in active && status in listOf("running","verifying")) job.put("status","paused")
                job.put("bytes", file(id).length())
                result.put(job)
            }
        }
        return result
    }
    private fun snapshot(): JSObject {
        val stat = StatFs(dir.path)
        val out = JSObject()
        out.put("jobs", jobs())
        out.put("installed", installed())
        out.put("total", stat.totalBytes)
        out.put("free", stat.availableBytes)
        out.put("sdk", Build.VERSION.SDK_INT)
        out.put("cache", ctx.cacheDir.walk().filter { it.isFile }.sumOf { it.length() })
        out.put("releases", JSONObject(get("releases") ?: "{}"))
        out.put("synced", get("synced")?.toLong() ?: 0)
        return out
    }

    private fun connect(url: String): HttpsURLConnection {
        val c = URL(url).openConnection() as HttpsURLConnection
        c.connectTimeout = 12000
        c.readTimeout = 25000
        c.setRequestProperty("User-Agent","Jithub-Android")
        return c
    }

    // Only a known project can change its own release. Retain the offline data on failure.
    private fun sync() {
        val latest = JSONObject(get("releases") ?: "{}")
        var checked = 0
        for ((id, app) in catalog) {
            val github = app.getJSONArray("sources").objects().find { it.getString("source")=="GitHub" } ?: continue
            runCatching {
                val repo = github.getString("url").substringAfter("github.com/").substringBefore("/releases/")
                val c = connect("https://api.github.com/repos/$repo/releases/latest")
                val release = try { JSONObject(c.inputStream.bufferedReader().use { it.readText() }) }
                    finally { c.disconnect() }
                val asset = release.getJSONArray("assets").objects().first { a ->
                    val n = a.getString("name").lowercase()
                    n.endsWith(".apk") && ("arm64" in n || "aarch64" in n) && "debug" !in n
                }
                val url = asset.getString("browser_download_url")
                val sha = asset.getString("digest").removePrefix("sha256:")
                require(url.startsWith("https://github.com/$repo/releases/download/") && sha.matches(Regex("[a-f0-9]{64}")))
                val data = JSONObject(github.toString())
                if (sha != github.getString("sha")) {
                    data.put("url",url).put("sha",sha).put("size",asset.getLong("size"))
                        .put("version",release.getString("tag_name").removePrefix("v")).put("code",0)
                        .put("added",java.time.Instant.parse(release.getString("published_at")).toEpochMilli())
                }
                latest.put(id,data)
                checked++
            }
        }
        check(checked>0) { "无法连接 GitHub，已保留本地目录" }
        put("releases",latest)
        put("synced",System.currentTimeMillis())
    }

    private fun verify(file: File, app: JSONObject, job: JSONObject) {
        val hash = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(131072)
            while (true) {
                val n = input.read(buffer)
                if (n < 0) break
                hash.update(buffer, 0, n)
            }
        }
        check(hash.digest().joinToString("") { "%02x".format(it) } == job.getString("sha")) { "文件校验失败" }
        val archive = pm.getPackageArchiveInfo(file.absolutePath,0)
        check(archive?.packageName == app.getString("pkg")) { "软件包不匹配" }
    }

    private fun hasWifi(): Boolean {
        val network = ctx.getSystemService(ConnectivityManager::class.java)
        return network.getNetworkCapabilities(network.activeNetwork)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)==true
    }

    private fun openPackage(url: String, offset: Long): HttpsURLConnection {
        val c = connect(url)
        try {
            if (url.startsWith("https://f-droid.org/")) c.connectTimeout = 5500
            if (offset>0) c.setRequestProperty("Range","bytes=$offset-")
            val code = c.responseCode
            if (code!=200 && code!=206) throw java.io.IOException("下载请求失败 ($code)")
            if (code==206) check(c.getHeaderField("Content-Range")?.startsWith("bytes $offset-")==true)
            return c
        } catch (e: Exception) {
            c.disconnect()
            throw e
        }
    }

    private fun download(id: String, app: JSONObject, args: JSONObject) {
        val source = args.getString("source")
        val s = if (source=="GitHub") JSONObject(get("releases") ?: "{}").optJSONObject(id) else null
        val release = s ?: app.getJSONArray("sources").objects().first { it.getString("source")==source }
        val wifi = args.optBoolean("wifi")
        check(!wifi || hasWifi()) { "请连接 Wi-Fi，或在设置中关闭仅 Wi-Fi 下载" }
        val sha = release.getString("sha")
        val size = release.getLong("size")
        val path = file(id)
        val old = get("job:$id")?.let { JSONObject(it) }
        check(active.add(id)) { "任务正在进行" }
        paused.remove(id)
        val job = JSONObject().put("id",id).put("version",release.getString("version")).put("sha",sha)
            .put("source",source).put("total",size).put("status","running")
        if (old?.optString("sha")!=sha || path.length()>=size) path.delete()
        put("job:$id",job)
        pool.execute {
            try {
                val url = release.getString("url")
                val offset = path.length()
                val c = try { openPackage(url, offset) } catch (e: java.io.IOException) {
                    if (id in paused || !url.startsWith("https://f-droid.org/repo/")) throw e
                    if (wifi && !hasWifi()) { paused.add(id); throw e }
                    // Same signed package and pinned digest from the bundled F-Droid index.
                    openPackage("https://mirror.kumi.systems/fdroid/repo/"+url.substringAfterLast('/'),offset)
                }
                try {
                    c.inputStream.use { input ->
                        FileOutputStream(path,c.responseCode==206).use { output ->
                            val buffer = ByteArray(131072)
                            var last = 0L
                            while (id !in paused) {
                                val now = System.currentTimeMillis()
                                if (wifi && now-last>1500) {
                                    if (!hasWifi()) { paused.add(id); break }
                                    last=now
                                }
                                val n=input.read(buffer)
                                if (n<0) break
                                check(output.channel.position()+n<=size) { "文件大小异常" }
                                output.write(buffer,0,n)
                            }
                        }
                    }
                } finally { c.disconnect() }
                if (id in paused) job.put("status","paused")
                else {
                    put("job:$id",job.put("status","verifying"))
                    verify(path,app,job)
                    job.put("status","done")
                }
            } catch (e: Exception) {
                if (id in paused) job.put("status","paused")
                else {
                    val message = if (e is java.io.IOException) "无法完成下载，请检查网络或切换来源后重试" else e.message
                    job.put("status","failed").put("message",message ?: "下载失败")
                }
            } finally {
                put("job:$id",job)
                active.remove(id)
                paused.remove(id)
            }
        }
    }

    private fun install(id: String, app: JSONObject) {
        val task = JSONObject(get("job:$id") ?: error("请先下载"))
        check(task.getString("status")=="done" && id !in active)
        verify(file(id),app,task)
        if (!pm.canRequestPackageInstalls()) {
            host.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+ctx.packageName)))
            error("授权后请再次点击安装")
        }
        val uri = FileProvider.getUriForFile(ctx,ctx.packageName+".fileprovider",file(id))
        host.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    }

    @Command
    fun request(invoke: Invoke) {
        val args = invoke.getArgs()
        val action = args.getString("action")
        val run = Runnable {
            try {
                val id = args.optString("id")
                val app = catalog[id]
                when (action) {
                    "sync" -> sync()
                    "status" -> { invoke.resolve(snapshot()); return@Runnable }
                    "progress" -> { val data = JSObject(); data.put("jobs",jobs()); invoke.resolve(data); return@Runnable }
                    "open" -> host.startActivity(pm.getLaunchIntentForPackage(app!!.getString("pkg")) ?: error("无法打开应用"))
                    "share" -> host.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(Intent.EXTRA_TEXT,args.getString("title")+" "+args.getString("url")),null))
                    "web" -> {
                        val uri=Uri.parse(args.getString("url"))
                        require(uri.scheme=="https")
                        host.startActivity(Intent(Intent.ACTION_VIEW,uri))
                    }
                    "download" -> download(id,app!!,args)
                    "pause" -> if (id in active) paused.add(id)
                    "remove" -> {
                        check(app!=null && id !in active) { "请先暂停下载" }
                        file(id).delete()
                        db.delete("state","k=?",arrayOf("job:$id"))
                    }
                    "install" -> install(id,app!!)
                    "clear" -> host.runOnUiThread { browser?.clearCache(true) }
                    else -> error("未知操作")
                }
                invoke.resolve()
            } catch(e: Exception) { invoke.reject(e.message ?: "操作失败") }
        }
        if (action=="sync" || action=="install") pool.execute(run) else worker.execute(run)
    }
}
