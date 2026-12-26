package com.aitodo.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.CookieManager;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * 教务登录会话 Cookie 的本机持久化备份。
 * 原因：WebView CookieManager 默认只把带 Expires/Max-Age 的 Cookie 写入磁盘，
 * 统一认证的会话型 Cookie（TGC/JSESSIONID 等）只驻内存，进程被杀或覆盖安装即丢失，
 * 导致 06:30 后台自动同步与冷启动同步掉登录。
 *
 * 安全边界：
 * - 只存于应用私有 MODE_PRIVATE SharedPreferences（与 WebView 自身 Cookie 库同级隔离）；
 * - 不上传、不写日志、不进云盘同步文件；仅由 WebView 在校验教务/统一认证页面时携带；
 * - 本地保存最长保留 7 天（服务端过期以服务端为准），「清除课表数据/清空数据/清除登录」时一并清除。
 */
final class CourseSessionCookies {
    private static final String PREFS = "aitodo_course_session";
    private static final String KEY_DATA = "cookie_jar_v1";
    private static final long MAX_AGE_MS = 7L * 24 * 3600 * 1000;

    private static final String[] ORIGINS = {
            "https://jw.ustc.edu.cn/",
            "https://id.ustc.edu.cn/"
    };
    private static final String[] KEYS = { "jw", "id" };

    private CourseSessionCookies() {}

    static synchronized void save(Context ctx) {
        try {
            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
            JSONObject root = new JSONObject();
            root.put("t", System.currentTimeMillis());
            int totalNames = 0;
            for (int i = 0; i < ORIGINS.length; i++) {
                JSONObject map = new JSONObject();
                String raw = cm.getCookie(ORIGINS[i]);
                if (raw != null && !raw.isEmpty()) {
                    String[] parts = raw.split(";\\s*");
                    for (String p : parts) {
                        int eq = p.indexOf('=');
                        if (eq <= 0) continue;
                        String name = p.substring(0, eq).trim();
                        String val = p.substring(eq + 1).trim();
                        if (name.isEmpty()) continue;
                        map.put(name, val);
                        totalNames++;
                    }
                }
                root.put(KEYS[i], map);
            }
            if (totalNames > 0) {
                SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
                sp.edit().putString(KEY_DATA, root.toString()).apply();
            }
        } catch (Exception ignored) {}
    }

    static synchronized void restore(Context ctx) {
        try {
            SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String raw = sp.getString(KEY_DATA, null);
            if (raw == null || raw.isEmpty()) return;
            JSONObject root = new JSONObject(raw);
            long savedAt = root.optLong("t", 0);
            if (savedAt <= 0 || System.currentTimeMillis() - savedAt > MAX_AGE_MS) {
                sp.edit().remove(KEY_DATA).apply();
                return;
            }
            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);

            List<String> urls = new ArrayList<>();
            List<String> vals = new ArrayList<>();
            for (int i = 0; i < ORIGINS.length; i++) {
                JSONObject map = root.optJSONObject(KEYS[i]);
                if (map == null) continue;
                Iterator<String> it = map.keys();
                while (it.hasNext()) {
                    String name = it.next();
                    String val = map.optString(name, null);
                    if (name == null || name.isEmpty() || val == null) continue;
                    if (val.contains(";") || val.contains("\n") || val.contains("\r")) continue;
                    urls.add(ORIGINS[i]);
                    vals.add(name + "=" + val + "; Path=/; Secure");
                }
            }
            if (vals.isEmpty()) return;
            final CountDownLatch latch = new CountDownLatch(vals.size());
            for (int i = 0; i < vals.size(); i++) {
                try {
                    cm.setCookie(urls.get(i), vals.get(i), ok -> latch.countDown());
                } catch (Exception e) {
                    latch.countDown();
                }
            }
            try { latch.await(1500, TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) {}
        } catch (Exception ignored) {}
    }

    static synchronized void clear(Context ctx) {
        try {
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply();
        } catch (Exception ignored) {}
    }
}
