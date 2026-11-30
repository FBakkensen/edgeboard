// Raw Input from the XENEON EDGE digitizer, in-process (ADR 0004). Windows touch is off for this user
// (HKCU TouchGate=0), so the panel's HID reports reach us only through Raw Input. The board window itself is
// the Raw Input target (RIDEV_INPUTSINK: delivered without focus); reports are decoded with the device's
// preparsed HID data via hid.dll, never by fixed byte offsets.
import koffi from 'koffi';
import type { FingerState } from './contacts';

const WM_INPUT = 0x00ff;
const RIDEV_INPUTSINK = 0x100, RIDEV_DEVNOTIFY = 0x2000;
const RID_INPUT = 0x10000003, RIDI_DEVICENAME = 0x20000007, RIDI_PREPARSEDDATA = 0x20000005;
const RIM_TYPEHID = 2;
const HIDP_INPUT = 0, HIDP_STATUS_SUCCESS = 0x00110000;
const PAGE_GD = 0x01, PAGE_DIG = 0x0d;
const USAGE_X = 0x30, USAGE_Y = 0x31, TIP_SWITCH = 0x42, CONTACT_ID = 0x51, CONTACT_COUNT = 0x54, USAGE_TOUCH_SCREEN = 0x04;
const HEADER = 24; // RAWINPUTHEADER on x64
const VALUE_CAPS_SIZE = 72;

export const XENEON_VID = 'VID_27C0';
export const PANEL = { width: 2560, height: 720 };

const user32 = koffi.load('user32.dll');
const hid = koffi.load('hid.dll');
const RegisterRawInputDevices = user32.func('bool __stdcall RegisterRawInputDevices(void *devices, uint32_t count, uint32_t size)');
const GetRawInputData = user32.func('uint32_t __stdcall GetRawInputData(uintptr_t raw, uint32_t command, _Out_ void *data, _Inout_ uint32_t *size, uint32_t headerSize)');
const GetRawInputDeviceInfoW = user32.func('uint32_t __stdcall GetRawInputDeviceInfoW(uintptr_t device, uint32_t command, _Out_ void *data, _Inout_ uint32_t *size)');
const HidP_GetCaps = hid.func('int32_t __stdcall HidP_GetCaps(void *preparsed, _Out_ void *caps)');
const HidP_GetValueCaps = hid.func('int32_t __stdcall HidP_GetValueCaps(int type, _Out_ void *caps, _Inout_ uint16_t *length, void *preparsed)');
const HidP_GetUsageValue = hid.func('int32_t __stdcall HidP_GetUsageValue(int type, uint16_t page, uint16_t collection, uint16_t usage, _Out_ uint32_t *value, void *preparsed, void *report, uint32_t length)');
const HidP_GetUsages = hid.func('int32_t __stdcall HidP_GetUsages(int type, uint16_t page, uint16_t collection, _Out_ uint16_t *usages, _Inout_ uint32_t *length, void *preparsed, void *report, uint32_t reportLength)');

const ok = (status: number) => (status >>> 0) === HIDP_STATUS_SUCCESS;

function deviceInfo(device: bigint, command: number): Buffer {
  const size = [0];
  GetRawInputDeviceInfoW(device, command, null, size);
  const unit = command === RIDI_DEVICENAME ? 2 : 1; // the name's size is in characters
  const buf = Buffer.alloc(size[0]! * unit + 2);
  GetRawInputDeviceInfoW(device, command, buf, size);
  return buf;
}

interface Axis { min: number; max: number }
interface Finger { collection: number; x: Axis; y: Axis }

/** Decoder for one HID digitizer, built from its preparsed data. */
class Digitizer {
  readonly name: string;
  readonly isXeneon: boolean;
  private readonly pp: Buffer;
  private readonly fingers: Finger[] = [];

  constructor(device: bigint) {
    this.name = deviceInfo(device, RIDI_DEVICENAME).toString('utf16le').replace(/\0[\s\S]*$/, '');
    this.isXeneon = this.name.toUpperCase().includes(XENEON_VID);
    this.pp = deviceInfo(device, RIDI_PREPARSEDDATA);
    if (!this.isXeneon) return;
    const caps = Buffer.alloc(64);
    HidP_GetCaps(this.pp, caps);
    const count = [caps.readUInt16LE(48)]; // NumberInputValueCaps
    const vcaps = Buffer.alloc(Math.max(1, count[0]!) * VALUE_CAPS_SIZE);
    HidP_GetValueCaps(HIDP_INPUT, vcaps, count, this.pp);
    const ys = new Map<number, Axis>();
    const xs: { collection: number; x: Axis }[] = [];
    for (let i = 0; i < count[0]!; i++) {
      const o = i * VALUE_CAPS_SIZE;
      const page = vcaps.readUInt16LE(o), collection = vcaps.readUInt16LE(o + 6), usage = vcaps.readUInt16LE(o + 56);
      const axis = { min: vcaps.readInt32LE(o + 40), max: vcaps.readInt32LE(o + 44) };
      if (page === PAGE_GD && usage === USAGE_X) xs.push({ collection, x: axis });
      if (page === PAGE_GD && usage === USAGE_Y) ys.set(collection, axis);
    }
    for (const f of xs) { const y = ys.get(f.collection); if (y) this.fingers.push({ collection: f.collection, x: f.x, y }); }
  }

  /** The finger collections and axis ranges this decoder found (diagnostics). */
  describe(): { name: string; fingers: Finger[] } { return { name: this.name, fingers: this.fingers }; }

  private value(page: number, collection: number, usage: number, report: Buffer): number | null {
    const v = [0];
    return ok(HidP_GetUsageValue(HIDP_INPUT, page, collection, usage, v, this.pp, report, report.length)) ? v[0]! : null;
  }

  private tip(collection: number, report: Buffer): boolean {
    const list = new Array<number>(32).fill(0), len = [32];
    return ok(HidP_GetUsages(HIDP_INPUT, PAGE_DIG, collection, list, len, this.pp, report, report.length)) && list.slice(0, len[0]).includes(TIP_SWITCH);
  }

  /** The fingers in one report, in panel pixels, plus how many of them are valid. */
  decode(report: Buffer): { fingers: FingerState[]; count: number | null } {
    const fingers = this.fingers.map((f) => {
      const x = this.value(PAGE_GD, f.collection, USAGE_X, report) ?? f.x.min;
      const y = this.value(PAGE_GD, f.collection, USAGE_Y, report) ?? f.y.min;
      return {
        id: this.value(PAGE_DIG, f.collection, CONTACT_ID, report), tip: this.tip(f.collection, report),
        x: Math.round(((x - f.x.min) * PANEL.width) / (f.x.max - f.x.min + 1)),
        y: Math.round(((y - f.y.min) * PANEL.height) / (f.y.max - f.y.min + 1)),
      };
    });
    return { fingers, count: this.value(PAGE_DIG, 0, CONTACT_COUNT, report) };
  }
}

const GetRawInputDeviceList = user32.func('uint32_t __stdcall GetRawInputDeviceList(_Out_ void *list, _Inout_ uint32_t *count, uint32_t size)');
const GetRegisteredRawInputDevices = user32.func('uint32_t __stdcall GetRegisteredRawInputDevices(_Out_ void *devices, _Inout_ uint32_t *count, uint32_t size)');
const WM_INPUT_DEVICE_CHANGE = 0x00fe;

/** Whether the touch-screen usage is still registered to `hwnd` as an input sink. */
function registeredTo(hwnd: bigint): boolean {
  const count = [0];
  GetRegisteredRawInputDevices(null, count, 16);
  if (!count[0]) return false;
  const list = Buffer.alloc(count[0] * 16);
  if (GetRegisteredRawInputDevices(list, count, 16) === 0xffffffff) return false;
  for (let i = 0; i < count[0]; i++) {
    const o = i * 16;
    if (list.readUInt16LE(o) === PAGE_DIG && list.readUInt16LE(o + 2) === USAGE_TOUCH_SCREEN
      && (list.readUInt32LE(o + 4) & RIDEV_INPUTSINK) && list.readBigUInt64LE(o + 8) === hwnd) return true;
  }
  return false;
}

/** The XENEON digitizers attached now, with what their decoder found (diagnostics and the startup log). */
export function probeXeneon(): { name: string; fingers: Finger[] }[] {
  const count = [0];
  GetRawInputDeviceList(null, count, 16);
  const list = Buffer.alloc(count[0]! * 16);
  GetRawInputDeviceList(list, count, 16);
  const out: { name: string; fingers: Finger[] }[] = [];
  for (let i = 0; i < count[0]!; i++) {
    if (list.readUInt32LE(i * 16 + 8) !== RIM_TYPEHID) continue;
    try {
      const dg = new Digitizer(list.readBigUInt64LE(i * 16));
      if (dg.isXeneon && dg.describe().fingers.length) out.push(dg.describe());
    } catch { /* a device without preparsed data */ }
  }
  return out;
}

export interface RawTouchWindow {
  getNativeWindowHandle(): Buffer;
  hookWindowMessage(message: number, callback: (wParam: Buffer, lParam: Buffer) => void): void;
  unhookWindowMessage(message: number): void;
}

/**
 * Makes the window the Raw Input target for XENEON touch reports and calls `onReport` with each decoded report.
 * Each report is copied out synchronously inside the hook (an HRAWINPUT is only valid during WM_INPUT).
 * The registration is checked every `checkMs` and renewed if anything replaced it.
 */
export function listenForXeneonTouch(win: RawTouchWindow, onReport: (fingers: FingerState[], count: number | null) => void,
  log: (line: string) => void, checkMs = 30_000): { registered: boolean; stop(): void } {
  const decoders = new Map<bigint, Digitizer>();
  const hwnd = win.getNativeWindowHandle().readBigUInt64LE(0);
  const register = () => {
    const rid = Buffer.alloc(16);
    rid.writeUInt16LE(PAGE_DIG, 0);
    rid.writeUInt16LE(USAGE_TOUCH_SCREEN, 2);
    rid.writeUInt32LE(RIDEV_INPUTSINK | RIDEV_DEVNOTIFY, 4);
    rid.writeBigUInt64LE(hwnd, 8);
    const ok = RegisterRawInputDevices(rid, 1, 16);
    log(ok ? 'TOUCH registered for XENEON reports' : 'TOUCH RegisterRawInputDevices failed');
    return ok;
  };
  let failures = 0;
  win.hookWindowMessage(WM_INPUT_DEVICE_CHANGE, () => { decoders.clear(); });
  win.hookWindowMessage(WM_INPUT, (_wParam, lParam) => {
    try {
      const raw = lParam.readBigUInt64LE(0);
      const size = [0];
      GetRawInputData(raw, RID_INPUT, null, size, HEADER);
      const buf = Buffer.alloc(size[0]!);
      if (GetRawInputData(raw, RID_INPUT, buf, size, HEADER) === 0xffffffff) return;
      if (buf.readUInt32LE(0) !== RIM_TYPEHID) return;
      const device = buf.readBigUInt64LE(8);
      let dg = decoders.get(device);
      if (!dg) { dg = new Digitizer(device); decoders.set(device, dg); log(`TOUCH first report from ${dg.isXeneon ? 'the XENEON' : 'another digitizer'}`); }
      if (!dg.isXeneon) return;
      const sizeHid = buf.readUInt32LE(HEADER), count = buf.readUInt32LE(HEADER + 4);
      for (let i = 0; i < count; i++) {
        const start = HEADER + 8 + i * sizeHid;
        const r = dg.decode(buf.subarray(start, start + sizeHid));
        onReport(r.fingers, r.count);
      }
    } catch (e) {
      if (failures++ < 5) log('TOUCH decode failed: ' + (e as Error).message);
    }
  });
  const registered = register();
  const timer = setInterval(() => { if (!registeredTo(hwnd)) { log('TOUCH registration was lost; renewing'); register(); } }, checkMs);
  return {
    registered,
    stop() { clearInterval(timer); win.unhookWindowMessage(WM_INPUT); win.unhookWindowMessage(WM_INPUT_DEVICE_CHANGE); },
  };
}
