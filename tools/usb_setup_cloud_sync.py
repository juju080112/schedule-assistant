# -*- coding: utf-8 -*-
# 一键用 USB 数据线给「日程助手」安装新版 APK 并导入科大云盘 Token、启动云盘 Markdown 同步。
# 特点：
#   - token 从本机科大云盘客户端数据库读取，绝不打印、不写入命令行参数；
#   - token 经临时文件通过 adb push 到手机 App 的外部私有目录（cloud_token.txt），
#     App 启动读取后立即删除手机上的该文件并保存到本机 localStorage；
#   - 最后验证电脑本地同步文件夹（默认 D:\日程同步）开始出现 .md 文件。
#
# 用法：
#   python -X utf8 tools\usb_setup_cloud_sync.py                  # 装 APK + 导入 token + 验证
#   python -X utf8 tools\usb_setup_cloud_sync.py --no-install     # 只导入 token（手机已装 v1.9.57+）
#   python -X utf8 tools\usb_setup_cloud_sync.py --apk D:\path\app-release.apk
import argparse
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
import time

ADB = r'D:\Android\Sdk\platform-tools\adb.exe'
PKG = 'com.aitodo.app'
REMOTE_DIR = '/sdcard/Android/data/' + PKG + '/files'
REMOTE_TOKEN = REMOTE_DIR + '/cloud_token.txt'
CLIENT_DATA = r'D:\software\kedacloud\科大云盘\seafile-data'
LOCAL_SYNC_DIR = r'D:\日程同步'
DEFAULT_APK = os.path.normpath(os.path.join(
    os.path.dirname(os.path.abspath(__file__)), '..', 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'))
TMP_DIR = r'D:\Harness\Workspace\.tmp'


def out(msg):
    sys.stdout.buffer.write((str(msg) + '\n').encode('utf-8'))
    sys.stdout.buffer.flush()


def run(cmd, timeout=120):
    r = subprocess.run(cmd, capture_output=True, timeout=timeout)
    return r.returncode, r.stdout.decode('utf-8', 'replace'), r.stderr.decode('utf-8', 'replace')


def ensure_device():
    run([ADB, 'start-server'], timeout=20)
    code, txt, err = run([ADB, 'devices'])
    devices = []
    for ln in txt.splitlines():
        m = re.match(r'^(\S+)\s+device$', ln.strip())
        if m:
            devices.append(m.group(1))
    if not devices:
        out('未检测到已连接且授权 USB 调试的手机。请插上数据线、解锁手机并在弹窗里允许 USB 调试后重试。')
        return None
    return devices[0]


def read_token():
    db = 'file:' + CLIENT_DATA.replace('\\', '/') + '/accounts.db?mode=ro'
    con = sqlite3.connect(db, uri=True)
    try:
        cols = [r[1] for r in con.execute('PRAGMA table_info(Accounts)')]
        row = con.execute('SELECT * FROM Accounts').fetchone()
    finally:
        con.close()
    if not row:
        raise SystemExit('本机科大云盘客户端未登录')
    tok = str(dict(zip(cols, row))['token']).strip()
    if not re.fullmatch(r'[0-9A-Za-z]{20,64}', tok):
        raise SystemExit('读取到的 token 格式异常（未打印内容）')
    return tok


def install_apk(apk):
    if not os.path.isfile(apk):
        out('找不到 APK：' + apk)
        return False
    out('正在安装 APK：' + apk)
    code, txt, err = run([ADB, 'install', '-r', apk], timeout=240)
    msg = (txt + '\n' + err).strip()
    out(msg)
    if code == 0 and 'Success' in msg:
        return True
    if 'INSTALL_FAILED_ABORTED' in msg:
        out('安装被手机端取消/拦截：请保持手机停在桌面、留意安装确认弹窗，2 秒后自动重试一次…')
        time.sleep(2)
        code, txt, err = run([ADB, 'install', '-r', apk], timeout=240)
        msg = (txt + '\n' + err).strip()
        out(msg)
        return code == 0 and 'Success' in msg
    return False


def push_token(dev):
    tok = read_token()
    os.makedirs(TMP_DIR, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix='ctok_', suffix='.bin', dir=TMP_DIR)
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(tok.encode('ascii'))
        run([ADB, '-s', dev, 'shell', 'mkdir', '-p', REMOTE_DIR], timeout=20)
        code, txt, err = run([ADB, '-s', dev, 'push', tmp, REMOTE_TOKEN], timeout=30)
        if code != 0:
            out('adb push token 文件失败：' + (txt + err).strip())
            return False
        code, _, _ = run([ADB, '-s', dev, 'shell', 'test', '-s', REMOTE_TOKEN], timeout=15)
        if code != 0:
            out('手机端未找到刚推送的 token 文件')
            return False
        out('Token 文件已推入手机 App 私有目录（未打印内容）')
        return True
    finally:
        try:
            os.remove(tmp)
        except Exception:
            pass
        tok = None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--apk', default=DEFAULT_APK)
    ap.add_argument('--no-install', action='store_true')
    ap.add_argument('--wait', type=int, default=180)
    ap.add_argument('--local-dir', default=LOCAL_SYNC_DIR)
    args = ap.parse_args()

    dev = ensure_device()
    if not dev:
        sys.exit(2)
    out('已连接设备：' + dev)

    if not args.no_install:
        if not install_apk(args.apk):
            out('APK 安装失败，已中止（未导入 token）。')
            sys.exit(3)

    if not push_token(dev):
        sys.exit(4)

    out('重启日程助手以自动读取并删除手机上的 token 文件…')
    run([ADB, '-s', dev, 'shell', 'am', 'force-stop', PKG], timeout=20)
    time.sleep(0.5)
    run([ADB, '-s', dev, 'shell', 'am', 'start', '-n', PKG + '/.MainActivity'], timeout=20)

    os.makedirs(args.local_dir, exist_ok=True)
    out('等待手机上传日程并同步到本地文件夹：' + args.local_dir)
    t0 = time.time()
    found = []
    while time.time() - t0 < args.wait:
        files = [n for n in os.listdir(args.local_dir) if n.endswith('.md') and os.path.getsize(os.path.join(args.local_dir, n)) > 0]
        if files:
            found = sorted(files)
            break
        time.sleep(3)
    if found:
        out('成功！耗时约 %.0f 秒，%s 当前共有 %d 个非空 .md 文件，例如：%s' % (
            time.time() - t0, args.local_dir, len(found), '、'.join(found[:5])))
        out('验证手机端已删除临时 token 文件…')
        code, _, _ = run([ADB, '-s', dev, 'shell', 'test', '-f', REMOTE_TOKEN], timeout=15)
        out('手机临时 token 文件仍存在（应已被 App 自动删除）：' + ('是' if code == 0 else '否（已自动清理）'))
    else:
        out('等待超时：本地文件夹暂未出现 .md。请查看手机 App「设置 → 云盘同步」里的状态/错误提示，或点「立即同步到云盘」。')
        sys.exit(5)


if __name__ == '__main__':
    main()
