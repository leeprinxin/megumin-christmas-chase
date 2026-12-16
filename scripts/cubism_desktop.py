"""Inspect and drive windows owned by the installed Cubism 5.3 Editor process."""
import argparse
import ctypes
from ctypes import wintypes
import json
import time
from pathlib import Path

import psutil
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
USER = ctypes.windll.user32
GDI = ctypes.windll.gdi32

USER.GetWindowDC.argtypes = [wintypes.HWND]
USER.GetWindowDC.restype = wintypes.HDC
USER.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
USER.ReleaseDC.restype = ctypes.c_int
USER.PrintWindow.argtypes = [wintypes.HWND, wintypes.HDC, wintypes.UINT]
USER.PrintWindow.restype = wintypes.BOOL
GDI.CreateCompatibleDC.argtypes = [wintypes.HDC]
GDI.CreateCompatibleDC.restype = wintypes.HDC
GDI.CreateCompatibleBitmap.argtypes = [wintypes.HDC, ctypes.c_int, ctypes.c_int]
GDI.CreateCompatibleBitmap.restype = wintypes.HBITMAP
GDI.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
GDI.SelectObject.restype = wintypes.HGDIOBJ
GDI.DeleteObject.argtypes = [wintypes.HGDIOBJ]
GDI.DeleteObject.restype = wintypes.BOOL
GDI.DeleteDC.argtypes = [wintypes.HDC]
GDI.DeleteDC.restype = wintypes.BOOL
GDI.GetDIBits.argtypes = [
    wintypes.HDC, wintypes.HBITMAP, wintypes.UINT, wintypes.UINT,
    ctypes.c_void_p, ctypes.c_void_p, wintypes.UINT,
]
GDI.GetDIBits.restype = ctypes.c_int

USER.SetProcessDPIAware()


def windows():
    pids = set()
    for process in psutil.process_iter(['pid', 'exe']):
        path = (process.info['exe'] or '').lower()
        if 'live2d cubism 5.3' in path and path.endswith(('java.exe', 'cubismeditor5.exe')):
            pids.add(process.pid)
    result = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def visit(hwnd, _):
        pid = wintypes.DWORD()
        USER.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value in pids:
            title = ctypes.create_unicode_buffer(1024)
            USER.GetWindowTextW(hwnd, title, 1024)
            rect = wintypes.RECT()
            USER.GetWindowRect(hwnd, ctypes.byref(rect))
            result.append({
                'hwnd': hwnd,
                'pid': pid.value,
                'title': title.value,
                'visible': bool(USER.IsWindowVisible(hwnd)),
                'rect': [rect.left, rect.top, rect.right, rect.bottom],
            })
        return True

    USER.EnumWindows(visit, 0)
    return result


def capture(window, out_path=None):
    hwnd = window['hwnd']
    left, top, right, bottom = window['rect']
    width, height = right - left, bottom - top
    if width <= 0 or height <= 0:
        raise RuntimeError('Window has no drawable bounds')
    source = USER.GetWindowDC(hwnd)
    destination = GDI.CreateCompatibleDC(source)
    bitmap = GDI.CreateCompatibleBitmap(source, width, height)
    old = GDI.SelectObject(destination, bitmap)
    success = USER.PrintWindow(hwnd, destination, 2)

    class Header(ctypes.Structure):
        _fields_ = [
            ('size', wintypes.DWORD), ('width', wintypes.LONG), ('height', wintypes.LONG),
            ('planes', wintypes.WORD), ('bits', wintypes.WORD), ('compression', wintypes.DWORD),
            ('sizeImage', wintypes.DWORD), ('xppm', wintypes.LONG), ('yppm', wintypes.LONG),
            ('used', wintypes.DWORD), ('important', wintypes.DWORD),
        ]

    header = Header(ctypes.sizeof(Header), width, -height, 1, 32, 0, 0, 0, 0, 0, 0)
    buffer = ctypes.create_string_buffer(width * height * 4)
    GDI.GetDIBits(destination, bitmap, 0, height, buffer, ctypes.byref(header), 0)
    output = Path(out_path) if out_path else (ROOT / 'artifacts' / f'cubism-{hwnd}.png')
    Image.frombuffer('RGB', (width, height), buffer.raw, 'raw', 'BGRX', 0, 1).save(output)
    GDI.SelectObject(destination, old)
    GDI.DeleteObject(bitmap)
    GDI.DeleteDC(destination)
    USER.ReleaseDC(hwnd, source)
    return {'path': str(output), 'success': bool(success), 'rect': window['rect']}


USER.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT]
USER.SetWindowPos.restype = wintypes.BOOL
USER.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
USER.SetForegroundWindow.argtypes = [wintypes.HWND]
USER.BringWindowToTop.argtypes = [wintypes.HWND]
USER.GetForegroundWindow.restype = wintypes.HWND
USER.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
USER.GetWindowThreadProcessId.restype = wintypes.DWORD
USER.AttachThreadInput.argtypes = [wintypes.DWORD, wintypes.DWORD, wintypes.BOOL]
USER.AttachThreadInput.restype = wintypes.BOOL


from contextlib import contextmanager


@contextmanager
def topmost(hwnd):
    USER.ShowWindow(hwnd, 9)
    USER.SetWindowPos(hwnd, wintypes.HWND(-1), 0, 0, 0, 0, 0x0001 | 0x0002)
    USER.BringWindowToTop(hwnd)
    USER.SetForegroundWindow(hwnd)
    time.sleep(0.15)
    try:
        yield
    finally:
        USER.SetWindowPos(hwnd, wintypes.HWND(-2), 0, 0, 0, 0, 0x0001 | 0x0002)


def focus(hwnd):
    fg = USER.GetForegroundWindow()
    fg_tid = USER.GetWindowThreadProcessId(fg, None) if fg else 0
    my_tid = ctypes.windll.kernel32.GetCurrentThreadId()
    target_tid = USER.GetWindowThreadProcessId(hwnd, None)
    if fg_tid and fg_tid != my_tid:
        USER.AttachThreadInput(my_tid, fg_tid, True)
    if target_tid and target_tid != my_tid:
        USER.AttachThreadInput(my_tid, target_tid, True)
    USER.ShowWindow(hwnd, 9)  # SW_RESTORE
    USER.SetWindowPos(hwnd, wintypes.HWND(-1), 0, 0, 0, 0, 0x0001 | 0x0002)  # TOPMOST
    USER.SetWindowPos(hwnd, wintypes.HWND(-2), 0, 0, 0, 0, 0x0001 | 0x0002)  # NOTOPMOST
    USER.BringWindowToTop(hwnd)
    USER.SetForegroundWindow(hwnd)
    if target_tid and target_tid != my_tid:
        USER.AttachThreadInput(my_tid, target_tid, False)
    if fg_tid and fg_tid != my_tid:
        USER.AttachThreadInput(my_tid, fg_tid, False)
    time.sleep(0.2)


def click(x, y, button='left', clicks=1):
    USER.SetCursorPos(int(x), int(y))
    time.sleep(0.05)
    down, up = (0x0002, 0x0004) if button == 'left' else (0x0008, 0x0010)
    for _ in range(clicks):
        USER.mouse_event(down, 0, 0, 0, 0)
        time.sleep(0.03)
        USER.mouse_event(up, 0, 0, 0, 0)
        time.sleep(0.06)


def drag(x1, y1, x2, y2, steps=14):
    USER.SetCursorPos(int(x1), int(y1))
    time.sleep(0.05)
    USER.mouse_event(0x0002, 0, 0, 0, 0)
    time.sleep(0.05)
    for i in range(1, steps + 1):
        nx = int(x1 + (x2 - x1) * i / steps)
        ny = int(y1 + (y2 - y1) * i / steps)
        USER.SetCursorPos(nx, ny)
        time.sleep(0.015)
    USER.mouse_event(0x0004, 0, 0, 0, 0)
    time.sleep(0.08)


VK = {
    'ctrl': 0x11, 'shift': 0x10, 'alt': 0x12, 'enter': 0x0D, 'esc': 0x1B,
    'tab': 0x09, 'space': 0x20, 'backspace': 0x08, 'delete': 0x2E,
    'up': 0x26, 'down': 0x28, 'left': 0x25, 'right': 0x27,
    **{f'f{i}': 0x6F + i for i in range(1, 13)},
}


def key_combo(combo):
    parts = [p.strip().lower() for p in combo.split('+')]
    vks = [VK[p] if p in VK else ord(p.upper()) for p in parts]
    for vk in vks:
        USER.keybd_event(vk, 0, 0, 0)
        time.sleep(0.02)
    for vk in reversed(vks):
        USER.keybd_event(vk, 0, 0x0002, 0)
        time.sleep(0.02)
    time.sleep(0.08)


def type_text(text):
    # Use clipboard + Ctrl+V for reliable Unicode/ASCII text entry without IME interference.
    CF_UNICODETEXT = 13
    GMEM_MOVEABLE = 0x0002
    K32 = ctypes.windll.kernel32
    K32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
    K32.GlobalAlloc.restype = wintypes.HGLOBAL
    K32.GlobalLock.argtypes = [wintypes.HGLOBAL]
    K32.GlobalLock.restype = ctypes.c_void_p
    K32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
    USER.SetClipboardData.argtypes = [wintypes.UINT, wintypes.HANDLE]
    USER.SetClipboardData.restype = wintypes.HANDLE

    data = (text + '\0').encode('utf-16-le')
    hmem = K32.GlobalAlloc(GMEM_MOVEABLE, len(data))
    ptr = K32.GlobalLock(hmem)
    ctypes.memmove(ptr, data, len(data))
    K32.GlobalUnlock(hmem)
    USER.OpenClipboard(0)
    USER.EmptyClipboard()
    USER.SetClipboardData(CF_UNICODETEXT, hmem)
    USER.CloseClipboard()
    time.sleep(0.05)
    key_combo('ctrl+v')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['list', 'capture'])
    parser.add_argument('--hwnd', type=int)
    parser.add_argument('--out')
    args = parser.parse_args()
    available = windows()
    if args.action == 'list':
        print(json.dumps(available, ensure_ascii=False))
    else:
        target = next(window for window in available if window['hwnd'] == args.hwnd)
        print(json.dumps(capture(target, args.out), ensure_ascii=False))
