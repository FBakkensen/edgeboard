"""Edgeboard touch bridge: streams XENEON EDGE touches as JSON lines, without focus or admin rights.

  python xeneon_touch.py [--parent PID]

Output: {"ev": "ready", "registered": bool, "xeneon_found": bool}, then {"ev": "down|move|up", "id": n, "x": px, "y": px}
where x/y are physical pixels relative to the XENEON panel (0..2560, 0..720).

Windows touch is off for this user (HKCU TouchGate=0), so touches only arrive here: Raw Input for digitizer usage
0x0D/0x04 with RIDEV_INPUTSINK on a hidden tool window, decoded through the device's preparsed HID data.
"""
import ctypes
import ctypes.wintypes as wt
import json
import sys
import time

u32 = ctypes.WinDLL("user32", use_last_error=True)
hid = ctypes.WinDLL("hid")
k32 = ctypes.WinDLL("kernel32")
u32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))

LRESULT = ctypes.c_ssize_t
WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM)
u32.DefWindowProcW.restype = LRESULT
u32.DefWindowProcW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
u32.CreateWindowExW.restype = wt.HWND
u32.CreateWindowExW.argtypes = [wt.DWORD, wt.LPCWSTR, wt.LPCWSTR, wt.DWORD, ctypes.c_int, ctypes.c_int,
                                ctypes.c_int, ctypes.c_int, wt.HWND, wt.HMENU, wt.HINSTANCE, wt.LPVOID]
u32.GetRawInputData.argtypes = [wt.HANDLE, wt.UINT, ctypes.c_void_p, ctypes.POINTER(wt.UINT), wt.UINT]
u32.GetRawInputDeviceInfoW.argtypes = [wt.HANDLE, wt.UINT, ctypes.c_void_p, ctypes.POINTER(wt.UINT)]
u32.GetRawInputDeviceList.argtypes = [ctypes.c_void_p, ctypes.POINTER(wt.UINT), wt.UINT]


class RAWINPUTDEVICE(ctypes.Structure):
    _fields_ = [("usUsagePage", wt.USHORT), ("usUsage", wt.USHORT), ("dwFlags", wt.DWORD), ("hwndTarget", wt.HWND)]


class RAWINPUTHEADER(ctypes.Structure):
    _fields_ = [("dwType", wt.DWORD), ("dwSize", wt.DWORD), ("hDevice", wt.HANDLE), ("wParam", wt.WPARAM)]


class RAWINPUTDEVICELIST(ctypes.Structure):
    _fields_ = [("hDevice", wt.HANDLE), ("dwType", wt.DWORD)]


class HIDP_CAPS(ctypes.Structure):
    _fields_ = [("Usage", wt.USHORT), ("UsagePage", wt.USHORT), ("InputReportByteLength", wt.USHORT),
                ("OutputReportByteLength", wt.USHORT), ("FeatureReportByteLength", wt.USHORT),
                ("Reserved", wt.USHORT * 17), ("NumberLinkCollectionNodes", wt.USHORT),
                ("NumberInputButtonCaps", wt.USHORT), ("NumberInputValueCaps", wt.USHORT),
                ("NumberInputDataIndices", wt.USHORT), ("NumberOutputButtonCaps", wt.USHORT),
                ("NumberOutputValueCaps", wt.USHORT), ("NumberOutputDataIndices", wt.USHORT),
                ("NumberFeatureButtonCaps", wt.USHORT), ("NumberFeatureValueCaps", wt.USHORT),
                ("NumberFeatureDataIndices", wt.USHORT)]


class HIDP_VALUE_CAPS(ctypes.Structure):
    _fields_ = [("UsagePage", wt.USHORT), ("ReportID", ctypes.c_ubyte), ("IsAlias", ctypes.c_ubyte),
                ("BitField", wt.USHORT), ("LinkCollection", wt.USHORT), ("LinkUsage", wt.USHORT),
                ("LinkUsagePage", wt.USHORT), ("IsRange", ctypes.c_ubyte), ("IsStringRange", ctypes.c_ubyte),
                ("IsDesignatorRange", ctypes.c_ubyte), ("IsAbsolute", ctypes.c_ubyte), ("HasNull", ctypes.c_ubyte),
                ("Reserved", ctypes.c_ubyte), ("BitSize", wt.USHORT), ("ReportCount", wt.USHORT),
                ("Reserved2", wt.USHORT * 5), ("UnitsExp", wt.ULONG), ("Units", wt.ULONG),
                ("LogicalMin", wt.LONG), ("LogicalMax", wt.LONG), ("PhysicalMin", wt.LONG), ("PhysicalMax", wt.LONG),
                ("Usage", wt.USHORT), ("UsageMax", wt.USHORT), ("_r", wt.USHORT * 6)]


class WNDCLASSW(ctypes.Structure):
    _fields_ = [("style", wt.UINT), ("lpfnWndProc", WNDPROC), ("cbClsExtra", ctypes.c_int), ("cbWndExtra", ctypes.c_int),
                ("hInstance", wt.HINSTANCE), ("hIcon", wt.HICON), ("hCursor", wt.HANDLE), ("hbrBackground", wt.HBRUSH),
                ("lpszMenuName", wt.LPCWSTR), ("lpszClassName", wt.LPCWSTR)]


RIDEV_INPUTSINK, RIDEV_DEVNOTIFY = 0x100, 0x2000
RID_INPUT, RID_HEADER, RIDI_DEVICENAME, RIDI_PREPARSEDDATA = 0x10000003, 0x10000005, 0x20000007, 0x20000005
HIDP_INPUT, HIDP_STATUS_SUCCESS = 0, 0x00110000
PAGE_GD, PAGE_DIG = 0x01, 0x0D
TIP_SWITCH, CONTACT_ID, CONTACT_COUNT = 0x42, 0x51, 0x54
WS_POPUP, WS_EX_TOOLWINDOW, WS_EX_NOACTIVATE = 0x80000000, 0x80, 0x08000000
XENEON_VID = "VID_27C0"
PANEL_W, PANEL_H = 2560, 720
STALE_S = 0.35  # a finger that stops reporting without a lift is released


def dev_name(h):
    n = wt.UINT(0)
    u32.GetRawInputDeviceInfoW(h, RIDI_DEVICENAME, None, ctypes.byref(n))
    buf = ctypes.create_unicode_buffer(n.value + 1)
    u32.GetRawInputDeviceInfoW(h, RIDI_DEVICENAME, buf, ctypes.byref(n))
    return buf.value


class Digitizer:
    """Preparsed-data decoder for one HID digitizer top-level collection."""

    def __init__(self, h):
        self.name = dev_name(h)
        n = wt.UINT(0)
        u32.GetRawInputDeviceInfoW(h, RIDI_PREPARSEDDATA, None, ctypes.byref(n))
        self.pp = ctypes.create_string_buffer(n.value)
        u32.GetRawInputDeviceInfoW(h, RIDI_PREPARSEDDATA, self.pp, ctypes.byref(n))
        self.caps = HIDP_CAPS()
        hid.HidP_GetCaps(self.pp, ctypes.byref(self.caps))
        cnt = wt.USHORT(self.caps.NumberInputValueCaps)
        arr = (HIDP_VALUE_CAPS * max(1, cnt.value))()
        hid.HidP_GetValueCaps(HIDP_INPUT, arr, ctypes.byref(cnt), self.pp)
        vcaps = list(arr[:cnt.value])
        xs = [c for c in vcaps if c.UsagePage == PAGE_GD and c.Usage == 0x30]
        ys = {c.LinkCollection: c for c in vcaps if c.UsagePage == PAGE_GD and c.Usage == 0x31}
        self.fingers = [(c.LinkCollection, c, ys.get(c.LinkCollection)) for c in xs]

    def value(self, page, lc, usage, rep):
        v = wt.ULONG()
        st = hid.HidP_GetUsageValue(HIDP_INPUT, page, lc, usage, ctypes.byref(v), self.pp, rep, len(rep)) & 0xFFFFFFFF
        return v.value if st == HIDP_STATUS_SUCCESS else None

    def tip(self, lc, rep):
        n = wt.ULONG(32)
        lst = (wt.USHORT * 32)()
        st = hid.HidP_GetUsages(HIDP_INPUT, PAGE_DIG, lc, lst, ctypes.byref(n), self.pp, rep, len(rep)) & 0xFFFFFFFF
        return (TIP_SWITCH in lst[:n.value]) if st == HIDP_STATUS_SUCCESS else None

    def contacts(self, rep):
        out = []
        for lc, xc, yc in self.fingers:
            x = self.value(PAGE_GD, lc, 0x30, rep)
            if x is None or yc is None:
                continue
            y = self.value(PAGE_GD, lc, 0x31, rep)
            rx = round((x - xc.LogicalMin) * PANEL_W / (xc.LogicalMax - xc.LogicalMin + 1))
            ry = round((y - yc.LogicalMin) * PANEL_H / (yc.LogicalMax - yc.LogicalMin + 1))
            out.append({"id": self.value(PAGE_DIG, lc, CONTACT_ID, rep), "tip": self.tip(lc, rep), "x": rx, "y": ry})
        return out


def xeneon_present():
    n = wt.UINT(0)
    u32.GetRawInputDeviceList(None, ctypes.byref(n), ctypes.sizeof(RAWINPUTDEVICELIST))
    arr = (RAWINPUTDEVICELIST * n.value)()
    u32.GetRawInputDeviceList(arr, ctypes.byref(n), ctypes.sizeof(RAWINPUTDEVICELIST))
    for d in arr[:n.value]:
        if d.dwType == 2:  # RIM_TYPEHID
            try:
                if XENEON_VID in dev_name(d.hDevice).upper():
                    return True
            except OSError:
                continue
    return False


def read_reports(lp, decoders):
    sz, hs = wt.UINT(0), ctypes.sizeof(RAWINPUTHEADER)
    u32.GetRawInputData(lp, RID_INPUT, None, ctypes.byref(sz), hs)
    buf = ctypes.create_string_buffer(sz.value)
    u32.GetRawInputData(lp, RID_INPUT, buf, ctypes.byref(sz), hs)
    hdr = RAWINPUTHEADER.from_buffer_copy(buf)
    dg = decoders.get(hdr.hDevice)
    if dg is None:
        dg = decoders[hdr.hDevice] = Digitizer(hdr.hDevice)
    size_hid = ctypes.c_uint32.from_buffer_copy(buf, hs).value
    count = ctypes.c_uint32.from_buffer_copy(buf, hs + 4).value
    return dg, [buf.raw[hs + 8 + i * size_hid: hs + 8 + (i + 1) * size_hid] for i in range(count)]


def parent_alive(pid):
    if not pid:
        return True
    h = k32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not h:
        return False
    code = wt.DWORD()
    ok = k32.GetExitCodeProcess(h, ctypes.byref(code))
    k32.CloseHandle(h)
    return bool(ok) and code.value == 259  # STILL_ACTIVE


def out(**kw):
    sys.stdout.write(json.dumps(kw) + "\n")
    sys.stdout.flush()


def main():
    args = sys.argv[1:]
    ppid = int(args[args.index("--parent") + 1]) if "--parent" in args else None
    hinst = k32.GetModuleHandleW(None)
    decoders, active, last = {}, {}, {"t": time.time()}

    def handle(dg, rep):
        n = dg.value(PAGE_DIG, 0, CONTACT_COUNT, rep)
        for c in dg.contacts(rep)[: n or None]:
            cid = c["id"]
            if cid is None:
                continue
            pos = (c["x"], c["y"])
            if c["tip"]:
                if cid not in active:
                    active[cid] = pos
                    out(ev="down", id=cid, x=pos[0], y=pos[1])
                elif active[cid] != pos:
                    active[cid] = pos
                    out(ev="move", id=cid, x=pos[0], y=pos[1])
            elif cid in active:
                x0, y0 = active.pop(cid)
                out(ev="up", id=cid, x=x0, y=y0)

    def proc(h, msg, wp, lp):
        if msg == 0x00FF:  # WM_INPUT
            hdr, hs = RAWINPUTHEADER(), ctypes.sizeof(RAWINPUTHEADER)
            sz = wt.UINT(hs)
            u32.GetRawInputData(lp, RID_HEADER, ctypes.byref(hdr), ctypes.byref(sz), hs)
            if hdr.dwType == 2:  # RIM_TYPEHID
                dg, reps = read_reports(lp, decoders)
                if XENEON_VID in dg.name.upper():
                    last["t"] = time.time()
                    for rep in reps:
                        handle(dg, rep)
        return u32.DefWindowProcW(h, msg, wp, lp)

    wproc = WNDPROC(proc)
    u32.RegisterClassW(ctypes.byref(WNDCLASSW(lpfnWndProc=wproc, hInstance=hinst, lpszClassName="EdgeboardTouch")))
    hwnd = u32.CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, "EdgeboardTouch", "edgeboard touch", WS_POPUP,
                               0, 0, 1, 1, None, None, hinst, None)  # never shown
    rid = (RAWINPUTDEVICE * 1)(RAWINPUTDEVICE(PAGE_DIG, 0x04, RIDEV_INPUTSINK | RIDEV_DEVNOTIFY, hwnd))
    ok = u32.RegisterRawInputDevices(rid, 1, ctypes.sizeof(RAWINPUTDEVICE))
    out(ev="ready", registered=bool(ok), xeneon_found=xeneon_present())
    msg, next_check = wt.MSG(), 0.0
    while True:
        while u32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 1):
            u32.TranslateMessage(ctypes.byref(msg))
            u32.DispatchMessageW(ctypes.byref(msg))
        if active and time.time() - last["t"] > STALE_S:
            for cid, (x, y) in list(active.items()):
                out(ev="up", id=cid, x=x, y=y)
            active.clear()
        if time.time() > next_check:
            if not parent_alive(ppid):
                return
            next_check = time.time() + 2
        time.sleep(0.004)


if __name__ == "__main__":
    try:
        main()
    except (BrokenPipeError, KeyboardInterrupt):
        pass
