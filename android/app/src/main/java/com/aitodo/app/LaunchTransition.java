package com.aitodo.app;

import android.animation.ValueAnimator;
import android.app.Activity;
import android.os.Build;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import com.getcapacitor.WebViewListener;

/** 每次新建主界面时接手系统启动图。提醒服务可能与多次启动共用进程。 */
final class LaunchTransition extends WebViewListener {
  private final boolean animate;
  private boolean dismissed;
  private WebView page;
  private FrameLayout cover;
  private final Runnable timeout = this::cancel;

  LaunchTransition(boolean freshStart) {
    animate = freshStart && (Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled());
  }

  // 部分系统重新打开任务时不交付系统启动图。用同一张图接续到页面首帧，
  // 使动画只依赖当前界面就绪，不依赖系统的退出动画回调。
  void attach(Activity activity) {
    if (!animate || dismissed) return;
    ViewGroup decor = (ViewGroup) activity.getWindow().getDecorView();
    cover = new FrameLayout(activity);
    cover.setBackgroundColor(android.graphics.Color.WHITE);
    cover.setImportantForAccessibility(android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    cover.setClickable(true);
    ImageView mark = new ImageView(activity);
    mark.setImageResource(R.drawable.splash);
    mark.setScaleType(ImageView.ScaleType.FIT_CENTER);
    int side = Math.round(288 * decor.getResources().getDisplayMetrics().density);
    cover.addView(mark, new FrameLayout.LayoutParams(side, side, Gravity.CENTER));
    decor.addView(cover, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    cover.postDelayed(timeout, 4000);
  }

  @Override public void onPageLoaded(WebView view) {
    if (page != null || "about:blank".equals(view.getUrl())) return;
    page = view;
    if (dismissed || !animate) {
      finishPage();
      return;
    }
    page.postOnAnimation(this::prepare);
  }

  private void prepare() {
    if (dismissed || cover == null) return;
    if (page.getWidth() == 0 || page.getHeight() == 0 || cover.getWidth() == 0) {
      page.postOnAnimation(this::prepare);
      return;
    }
    // 安全区会让覆盖层和 WebView 的中心不同。288dp 启动图含 192dp 有效区域。
    int[] web = new int[2], logo = new int[2];
    page.getLocationOnScreen(web);
    cover.getLocationOnScreen(logo);
    int x = logo[0] - web[0] + cover.getWidth() / 2;
    int y = logo[1] - web[1] + cover.getHeight() / 2;
    int side = Math.round(192 * page.getResources().getDisplayMetrics().density);
    page.evaluateJavascript("window.launchMotion && launchMotion.prepare(" +
        x + "," + y + "," + side + "," + page.getWidth() + ")",
        result -> revealAfterPaint("true".equals(result)));
  }

  private void revealAfterPaint(boolean ready) {
    if (dismissed) return;
    page.postVisualStateCallback(0, new WebView.VisualStateCallback() {
      @Override public void onComplete(long requestId) {
        page.postOnAnimation(() -> {
          if (dismissed) return;
          dismiss();
          if (ready) page.evaluateJavascript("window.launchMotion && launchMotion.play()", null);
          else finishPage();
        });
      }
    });
  }

  private void dismiss() {
    dismissed = true;
    if (cover == null) return;
    cover.removeCallbacks(timeout);
    if (cover.getParent() instanceof ViewGroup) ((ViewGroup) cover.getParent()).removeView(cover);
    cover = null;
  }

  private void finishPage() {
    if (page != null) page.evaluateJavascript("window.launchMotion && launchMotion.finish()", null);
  }

  void cancel() {
    dismiss();
    finishPage();
  }
}
