package com.aitodo.app;

import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.splashscreen.SplashScreenViewProvider;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
  private boolean firstFrameReady;
  private SplashScreenViewProvider launchScreen;

  private void showContent() {
    firstFrameReady = true;
    if (launchScreen == null) return;
    SplashScreenViewProvider screen = launchScreen;
    launchScreen = null;
    screen.getView().animate().alpha(0f).setDuration(130).withEndAction(screen::remove).start();
  }

  @Override
  public void onCreate(Bundle savedInstanceState) {
    // 冷启动时等本地页面完成首次排版，避免先闪出白屏和三个错误的 0。
    SplashScreen splash = SplashScreen.installSplashScreen(this);
    bridgeBuilder.addWebViewListener(new WebViewListener() {
      @Override public void onPageLoaded(WebView view) {
        if (firstFrameReady || "about:blank".equals(view.getUrl())) return;
        view.postVisualStateCallback(0, new WebView.VisualStateCallback() {
          @Override public void onComplete(long requestId) {
            view.postOnAnimation(MainActivity.this::showContent);
          }
        });
      }
    });
    registerPlugin(BarPlugin.class);
    registerPlugin(CoursePlugin.class);
    registerPlugin(SystemPlugin.class);
    registerPlugin(CloudHttpPlugin.class);
    super.onCreate(savedInstanceState);
    // 保留启动图覆盖层，WebView 可以同时绘制。加载异常时也不会一直挡住页面。
    splash.setOnExitAnimationListener(screen -> {
      launchScreen = screen;
      if (firstFrameReady) showContent();
      else screen.getView().postDelayed(this::showContent, 4000);
    });
    AppWindow.fit(this);
    /* v1.9.53：关闭 WebView 原生边缘回弹（拉伸），固定顶栏/底栏不再被系统带着动；
       页面顶部的弹性由 JS 自制回弹提供。 */
    try {
      android.webkit.WebView wv = getBridge().getWebView();
      if (wv != null) wv.setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
    } catch (Exception e) {}
    maybeExportDiag();
  }

  /** v1.7.1：把登录窗口的结果直接转发给 CoursePlugin（静态回传，不依赖 Capacitor 调度） */
  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    super.onActivityResult(requestCode, resultCode, data);
    if (requestCode == CoursePlugin.REQ_LOGIN) {
      CoursePlugin.onLoginResult(resultCode, data);
    }
  }

  /** v1.9.5：已在运行时再次收到 Intent 也要能触发导出 */
  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    maybeExportDiag();
  }

  /**
   * v1.9.5 维护入口：用 adb 直接触发「导出课表诊断」，不必在设置界面里点按钮
   * （设置子页会记住上次打开的位置，脚本盲点容易误触「清除本地课表数据」）。
   *
   *   adb shell am start -a com.aitodo.app.EXPORT_DIAG -n com.aitodo.app/.MainActivity
   *
   * 导出文件落在 /sdcard/Android/data/com.aitodo.app/files/，adb 可直接 pull。
   */
  private void maybeExportDiag() {
    Intent it = getIntent();
    if (it == null) return;
    String action = it.getAction();
    String data = it.getData() == null ? null : it.getData().toString();
    boolean want = "com.aitodo.app.EXPORT_DIAG".equals(action)
            || (data != null && data.startsWith("aitodo://export-diag"));
    if (!want) return;
    new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
      @Override
      public void run() {
        CoursePlugin.requestExport();
      }
    }, 1500);
  }
}
