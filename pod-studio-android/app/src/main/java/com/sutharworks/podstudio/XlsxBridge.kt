package com.sutharworks.podstudio

import android.annotation.SuppressLint
import android.content.Context
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject

/**
 * Reuses the exact Chrome Extension JS modules (xlsx-import.js, xlsx-export.js, fillers.js)
 * inside an off-screen WebView for 100% schema/parsing parity.
 */
class XlsxBridge(private val context: Context) {

    @SuppressLint("SetJavaScriptEnabled")
    fun parseXlsx(bytes: ByteArray, onResult: (List<ListingItem>?, String?) -> Unit) {
        val webView = WebView(context)
        webView.settings.javaScriptEnabled = true
        val importJs = context.assets.open("extension/xlsx-import.js").bufferedReader().use { it.readText() }
        val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)

        webView.addJavascriptInterface(object {
            @JavascriptInterface
            fun onParsed(json: String) {
                webView.post {
                    try {
                        val arr = JSONArray(json)
                        val list = mutableListOf<ListingItem>()
                        for (i in 0 until arr.length()) {
                            val o = arr.getJSONObject(i)
                            val tagsArr = o.getJSONArray("tags")
                            val tags = (0 until tagsArr.length()).map { tagsArr.getString(it) }
                            val image = o.getString("image")
                            val date = o.getString("date")
                            val trArr = o.optJSONArray("translations")
                            val translations = if (trArr != null) {
                                (0 until trArr.length()).map { ti ->
                                    val tr = trArr.getJSONObject(ti)
                                    val trTagsArr = tr.optJSONArray("tags")
                                    val trTags = if (trTagsArr != null) {
                                        (0 until trTagsArr.length()).map { k -> trTagsArr.getString(k) }
                                    } else emptyList()
                                    ListingTranslation(
                                        language = tr.optString("language", ""),
                                        title = tr.optString("title", ""),
                                        description = tr.optString("description", ""),
                                        tags = trTags
                                    )
                                }.filter { it.language.isNotBlank() }
                            } else emptyList()
                            list.add(
                                ListingItem(
                                    number = i + 1,
                                    id = "$date::$image",
                                    date = date,
                                    topic = o.getString("topic"),
                                    title = o.getString("title"),
                                    description = o.getString("description"),
                                    tags = tags,
                                    imageName = image,
                                    translations = translations
                                )
                            )
                        }
                        onResult(list, null)
                    } catch (e: Exception) {
                        onResult(null, e.message ?: "Failed to parse workbook")
                    } finally {
                        webView.destroy()
                    }
                }
            }

            @JavascriptInterface
            fun onError(err: String) {
                webView.post {
                    onResult(null, err)
                    webView.destroy()
                }
            }
        }, "AndroidBridge")

        val html = """
            <!doctype html><html><head><script>$importJs</script></head><body>
            <script>
            (async () => {
              try {
                const bin = atob('$b64');
                const bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
                const rows = await window.RedbubbleXlsx.importListings(blob);
                AndroidBridge.onParsed(JSON.stringify(rows));
              } catch (e) {
                AndroidBridge.onError(e && e.message ? e.message : String(e));
              }
            })();
            </script></body></html>
        """.trimIndent()

        webView.loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null)
    }

    @SuppressLint("SetJavaScriptEnabled")
    fun buildSampleXlsx(onResult: (ByteArray?, String?) -> Unit) {
        val webView = WebView(context)
        webView.settings.javaScriptEnabled = true
        val exportJs = context.assets.open("extension/xlsx-export.js").bufferedReader().use { it.readText() }

        webView.addJavascriptInterface(object {
            @JavascriptInterface
            fun onBuilt(b64: String) {
                webView.post {
                    onResult(Base64.decode(b64, Base64.DEFAULT), null)
                    webView.destroy()
                }
            }

            @JavascriptInterface
            fun onError(err: String) {
                webView.post {
                    onResult(null, err)
                    webView.destroy()
                }
            }
        }, "AndroidBridge")

        val html = """
            <!doctype html><html><head><script>$exportJs</script></head><body>
            <script>
            (() => {
              try {
                const bytes = window.PodXlsxExport.buildSampleXlsxBytes();
                let bin = '';
                for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
                AndroidBridge.onBuilt(btoa(bin));
              } catch (e) {
                AndroidBridge.onError(e && e.message ? e.message : String(e));
              }
            })();
            </script></body></html>
        """.trimIndent()

        webView.loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null)
    }
}
