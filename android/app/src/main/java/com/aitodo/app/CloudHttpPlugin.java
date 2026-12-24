package com.aitodo.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.UUID;

/**
 * v1.9.56：供「云盘同步」调用科大云盘 HTTP 接口的原生通道。
 * WebView 网页直接 fetch pan.ustc.edu.cn 会受跨域限制；这里由 Java 层发 HTTPS 请求。
 * 只按 JS 传入的 url / headers / body 转发，token 由 JS 侧持有，本类不存储也不写日志。
 */
@CapacitorPlugin(name = "CloudHttp")
public class CloudHttpPlugin extends Plugin {

    private static final int MAX_BODY = 20 * 1024 * 1024;

    @PluginMethod
    public void http(final PluginCall call) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                try {
                    String url = call.getString("url", "");
                    if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) {
                        call.reject("非法的请求地址");
                        return;
                    }
                    String method = call.getString("method", "GET");
                    if (method == null || method.isEmpty()) method = "GET";
                    method = method.toUpperCase(java.util.Locale.US);
                    conn = (HttpURLConnection) new URL(url).openConnection();
                    conn.setRequestMethod(method);
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(30000);
                    conn.setInstanceFollowRedirects(true);
                    conn.setRequestProperty("User-Agent", "ScheduleAssistant-Android");

                    JSObject headers = call.getObject("headers", null);
                    if (headers != null) {
                        Iterator<String> it = headers.keys();
                        while (it.hasNext()) {
                            String k = it.next();
                            String v = headers.getString(k);
                            if (k != null && v != null) conn.setRequestProperty(k, v);
                        }
                    }

                    String body = call.getString("body", null);
                    if (body != null && !"GET".equals(method) && !"HEAD".equals(method)) {
                        byte[] b = body.getBytes(StandardCharsets.UTF_8);
                        conn.setDoOutput(true);
                        conn.setFixedLengthStreamingMode(b.length);
                        OutputStream os = conn.getOutputStream();
                        try { os.write(b); os.flush(); } finally { os.close(); }
                    }

                    resolveResponse(call, conn);
                } catch (Exception e) {
                    call.reject(errText(e));
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }
        }).start();
    }

    @PluginMethod
    public void upload(final PluginCall call) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                try {
                    String url = call.getString("url", "");
                    if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) {
                        call.reject("非法的上传地址");
                        return;
                    }
                    String fileName = call.getString("fileName", "data.md");
                    String content = call.getString("content", "");
                    String safeName = sanitizeFileName(fileName);
                    String boundary = "----ScheduleAssistantBoundary" + UUID.randomUUID().toString().replace("-", "");

                    ByteArrayOutputStream buf = new ByteArrayOutputStream();
                    JSObject fields = call.getObject("fields", null);
                    if (fields != null) {
                        Iterator<String> it = fields.keys();
                        while (it.hasNext()) {
                            String k = it.next();
                            String v = fields.getString(k, "");
                            writeUtf8(buf, "--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + sanitizeFileName(k) + "\"\r\n\r\n");
                            writeUtf8(buf, v == null ? "" : v);
                            writeUtf8(buf, "\r\n");
                        }
                    }
                    writeUtf8(buf, "--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"" + safeName + "\"\r\n");
                    writeUtf8(buf, "Content-Type: application/octet-stream\r\n\r\n");
                    buf.write(content.getBytes(StandardCharsets.UTF_8));
                    writeUtf8(buf, "\r\n--" + boundary + "--\r\n");

                    byte[] payload = buf.toByteArray();
                    conn = (HttpURLConnection) new URL(url).openConnection();
                    conn.setRequestMethod("POST");
                    conn.setDoOutput(true);
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(60000);
                    conn.setInstanceFollowRedirects(true);
                    conn.setRequestProperty("User-Agent", "ScheduleAssistant-Android");
                    conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
                    conn.setFixedLengthStreamingMode(payload.length);
                    OutputStream os = conn.getOutputStream();
                    try { os.write(payload); os.flush(); } finally { os.close(); }

                    resolveResponse(call, conn);
                } catch (Exception e) {
                    call.reject(errText(e));
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }
        }).start();
    }

    /**
     * USB 配网式导入：电脑脚本把 token 写到 getExternalFilesDir(null)/cloud_token.txt，
     * App 读取后立即删除该文件，只把 token 交给 JS 存入本机 localStorage。
     * 不打印内容、不写日志，token 不经过命令行参数。
     */
    @PluginMethod
    public void takeProvisionedToken(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("found", false);
        java.io.File dir = getContext().getExternalFilesDir(null);
        if (dir == null) { call.resolve(ret); return; }
        java.io.File f = new java.io.File(dir, "cloud_token.txt");
        if (!f.exists()) { call.resolve(ret); return; }
        try {
            InputStream is = new java.io.FileInputStream(f);
            byte[] buf = new byte[1024];
            int n = 0, r;
            while (n < buf.length && (r = is.read(buf, n, buf.length - n)) != -1) n += r;
            is.close();
            String text = new String(buf, 0, n, StandardCharsets.UTF_8).trim();
            f.delete();
            if (text.matches("[0-9A-Za-z]{20,64}")) {
                ret.put("found", true);
                ret.put("token", text);
            }
        } catch (Exception ignored) {
            try { f.delete(); } catch (Exception ignored2) {}
        }
        call.resolve(ret);
    }

    private static void writeUtf8(ByteArrayOutputStream out, String s) throws Exception {
        out.write(s.getBytes(StandardCharsets.UTF_8));
    }

    private static String sanitizeFileName(String s) {
        if (s == null) return "data.md";
        return s.replace("\"", "").replace("\r", "").replace("\n", "").replace("\\", "_");
    }

    private static void resolveResponse(PluginCall call, HttpURLConnection conn) throws Exception {
        int code = conn.getResponseCode();
        InputStream is = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        if (is != null) {
            try {
                byte[] tmp = new byte[8192];
                int n;
                int total = 0;
                while ((n = is.read(tmp)) != -1) {
                    total += n;
                    if (total > MAX_BODY) break;
                    bos.write(tmp, 0, n);
                }
            } finally {
                is.close();
            }
        }
        JSObject ret = new JSObject();
        ret.put("status", code);
        ret.put("body", bos.toString("UTF-8"));
        call.resolve(ret);
    }

    private static String errText(Exception e) {
        String m = e.getMessage() == null ? "" : e.getMessage().replaceAll("https?://\\S+", "<url>");
        return e.getClass().getSimpleName() + (m.isEmpty() ? "" : (": " + m));
    }
}
