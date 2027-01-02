using System.Runtime.InteropServices;

namespace Pixelnite.InputBridge;

public sealed class MediaInputController
{
    private const uint INPUT_MOUSE = 0;
    private const uint INPUT_KEYBOARD = 1;

    private const uint MOUSEEVENTF_MOVE = 0x0001;
    private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    private const uint MOUSEEVENTF_LEFTUP = 0x0004;
    private const uint MOUSEEVENTF_WHEEL = 0x0800;

    private const uint KEYEVENTF_KEYUP = 0x0002;

    private const ushort VK_ESCAPE = 0x1B;
    private const ushort VK_SPACE = 0x20;
    private const ushort VK_LEFT = 0x25;
    private const ushort VK_RIGHT = 0x27;
    private const ushort VK_F = 0x46;
    private const ushort VK_S = 0x53;
    private const ushort VK_F11 = 0x7A;
    private const ushort VK_BROWSER_BACK = 0xA6;
    private const ushort VK_VOLUME_DOWN = 0xAE;
    private const ushort VK_VOLUME_UP = 0xAF;

    private const long CursorTickMs = 16;
    private const long ScrollTickMs = 32;
    private const long SeekRepeatMs = 250;
    private const long VolumeRepeatMs = 160;
    private const double MaxCursorSpeedPx = 18.0;

    [StructLayout(LayoutKind.Sequential)]
    private struct INPUT
    {
        public uint type;
        public InputUnion u;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion
    {
        [FieldOffset(0)]
        public MOUSEINPUT mi;

        [FieldOffset(0)]
        public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    private bool _leftMouseDown;
    private bool _prevBack;
    private bool _prevPlayPause;
    private bool _prevFullscreenVideo;
    private bool _prevBrowserBack;
    private bool _prevSkipIntro;
    private bool _prevAppFullscreen;

    private long _lastCursorAt;
    private long _lastScrollAt;
    private long _lastSeekAt;
    private long _lastVolumeAt;
    private string? _lastSeekDir;
    private string? _lastVolumeDir;

    private double _fracX;
    private double _fracY;

    public void UpdateDs4(Ds4State s, ControllerConfig cfg)
    {
        double lx = (s.LeftX - 128) / 128.0;
        double ly = (s.LeftY - 128) / 128.0;
        double ry = (s.RightY - 128) / 128.0;
        if (cfg.InvertLeftY) ly = -ly;
        if (cfg.InvertRightY) ry = -ry;

        bool dpadUp = s.DPad is 0 or 1 or 7;
        bool dpadRight = s.DPad is 1 or 2 or 3;
        bool dpadDown = s.DPad is 3 or 4 or 5;
        bool dpadLeft = s.DPad is 5 or 6 or 7;

        bool confirm = cfg.SwapFaceButtons ? s.Circle : s.Cross;
        bool back = cfg.SwapFaceButtons ? s.Cross : s.Circle;

        Apply(
            lx,
            ly,
            ry,
            dpadUp,
            dpadDown,
            dpadLeft,
            dpadRight,
            confirm,
            back,
            playPause: s.Square,
            fullscreenVideo: s.Triangle,
            browserBack: s.L1,
            skipIntro: s.R1,
            appFullscreen: s.Options,
            cfg
        );
    }

    public void UpdateXInput(XInputRawState s, ControllerConfig cfg)
    {
        double lx = s.ThumbLX / 32767.0;
        double ly = -(s.ThumbLY / 32767.0); // XInput +Y is up; screen +Y is down
        double ry = -(s.ThumbRY / 32767.0);
        if (cfg.InvertLeftY) ly = -ly;
        if (cfg.InvertRightY) ry = -ry;

        bool confirm = cfg.SwapFaceButtons ? s.B : s.A;
        bool back = cfg.SwapFaceButtons ? s.A : s.B;

        Apply(
            lx,
            ly,
            ry,
            s.DPadUp,
            s.DPadDown,
            s.DPadLeft,
            s.DPadRight,
            confirm,
            back,
            playPause: s.X,
            fullscreenVideo: s.Y,
            browserBack: s.LB,
            skipIntro: s.RB,
            appFullscreen: s.Start,
            cfg
        );
    }

    public void Reset()
    {
        if (_leftMouseDown)
        {
            SendMouse(0, 0, 0, MOUSEEVENTF_LEFTUP);
            _leftMouseDown = false;
        }
        _prevBack = false;
        _prevPlayPause = false;
        _prevFullscreenVideo = false;
        _prevBrowserBack = false;
        _prevSkipIntro = false;
        _prevAppFullscreen = false;
        _lastSeekDir = null;
        _lastVolumeDir = null;
        _lastSeekAt = 0;
        _lastVolumeAt = 0;
        _lastCursorAt = 0;
        _lastScrollAt = 0;
        _fracX = 0;
        _fracY = 0;
    }

    private void Apply(
        double lx,
        double ly,
        double ry,
        bool dpadUp,
        bool dpadDown,
        bool dpadLeft,
        bool dpadRight,
        bool confirm,
        bool back,
        bool playPause,
        bool fullscreenVideo,
        bool browserBack,
        bool skipIntro,
        bool appFullscreen,
        ControllerConfig cfg)
    {
        long now = Environment.TickCount64;

        // Cursor movement (left stick, quadratic curve, frame-rate independent)
        if (now - _lastCursorAt >= CursorTickMs)
        {
            _lastCursorAt = now;
            double dz = Math.Clamp(Math.Max(15, cfg.LeftStickDeadzone), 15, 45) / 100.0;
            double mag = Math.Sqrt(lx * lx + ly * ly);
            if (mag > dz && mag > 1e-6)
            {
                double norm = Math.Min(1.0, (mag - dz) / (1.0 - dz));
                double speed = MaxCursorSpeedPx * norm * norm;
                _fracX += (lx / mag) * speed;
                _fracY += (ly / mag) * speed;

                int dx = (int)Math.Truncate(_fracX);
                int dy = (int)Math.Truncate(_fracY);
                if (dx != 0 || dy != 0)
                {
                    _fracX -= dx;
                    _fracY -= dy;
                    SendMouse(dx, dy, 0, MOUSEEVENTF_MOVE);
                }
            }
            else
            {
                _fracX = 0;
                _fracY = 0;
            }
        }

        // Scroll (right stick Y)
        if (now - _lastScrollAt >= ScrollTickMs)
        {
            _lastScrollAt = now;
            const double scrollDz = 0.20;
            double absRy = Math.Abs(ry);
            if (absRy > scrollDz)
            {
                double norm = Math.Min(1.0, (absRy - scrollDz) / (1.0 - scrollDz));
                // Push stick up (ry < 0) => scroll up (positive wheel delta)
                int delta = (int)Math.Round(-Math.Sign(ry) * norm * 60.0);
                if (delta != 0)
                {
                    SendMouse(0, 0, unchecked((uint)delta), MOUSEEVENTF_WHEEL);
                }
            }
        }

        // Confirm => Left Mouse Button hold/release (supports seek-bar dragging)
        if (confirm && !_leftMouseDown)
        {
            SendMouse(0, 0, 0, MOUSEEVENTF_LEFTDOWN);
            _leftMouseDown = true;
        }
        else if (!confirm && _leftMouseDown)
        {
            SendMouse(0, 0, 0, MOUSEEVENTF_LEFTUP);
            _leftMouseDown = false;
        }

        // Single-edge button mappings
        if (back && !_prevBack) SendKeyTap(VK_ESCAPE);
        if (playPause && !_prevPlayPause) SendKeyTap(VK_SPACE);
        if (fullscreenVideo && !_prevFullscreenVideo) SendKeyTap(VK_F);
        if (browserBack && !_prevBrowserBack) SendKeyTap(VK_BROWSER_BACK);
        if (skipIntro && !_prevSkipIntro) SendKeyTap(VK_S);
        if (appFullscreen && !_prevAppFullscreen) SendKeyTap(VK_F11);

        _prevBack = back;
        _prevPlayPause = playPause;
        _prevFullscreenVideo = fullscreenVideo;
        _prevBrowserBack = browserBack;
        _prevSkipIntro = skipIntro;
        _prevAppFullscreen = appFullscreen;

        // D-Pad Left / Right => Seek ±10s with repeat
        string? seekDir = dpadLeft ? "left" : dpadRight ? "right" : null;
        if (seekDir is not null)
        {
            if (seekDir != _lastSeekDir || now - _lastSeekAt >= SeekRepeatMs)
            {
                _lastSeekDir = seekDir;
                _lastSeekAt = now;
                SendKeyTap(seekDir == "left" ? VK_LEFT : VK_RIGHT);
            }
        }
        else
        {
            _lastSeekDir = null;
            _lastSeekAt = 0;
        }

        // D-Pad Up / Down => System Volume with repeat
        string? volDir = dpadUp ? "up" : dpadDown ? "down" : null;
        if (volDir is not null)
        {
            if (volDir != _lastVolumeDir || now - _lastVolumeAt >= VolumeRepeatMs)
            {
                _lastVolumeDir = volDir;
                _lastVolumeAt = now;
                SendKeyTap(volDir == "up" ? VK_VOLUME_UP : VK_VOLUME_DOWN);
            }
        }
        else
        {
            _lastVolumeDir = null;
            _lastVolumeAt = 0;
        }
    }

    private static void SendMouse(int dx, int dy, uint mouseData, uint flags)
    {
        var input = new INPUT
        {
            type = INPUT_MOUSE,
            u = new InputUnion
            {
                mi = new MOUSEINPUT
                {
                    dx = dx,
                    dy = dy,
                    mouseData = mouseData,
                    dwFlags = flags,
                    time = 0,
                    dwExtraInfo = IntPtr.Zero
                }
            }
        };
        SendInput(1, new[] { input }, Marshal.SizeOf<INPUT>());
    }

    private static void SendKeyTap(ushort vk)
    {
        var inputs = new INPUT[]
        {
            new()
            {
                type = INPUT_KEYBOARD,
                u = new InputUnion
                {
                    ki = new KEYBDINPUT
                    {
                        wVk = vk,
                        wScan = 0,
                        dwFlags = 0,
                        time = 0,
                        dwExtraInfo = IntPtr.Zero
                    }
                }
            },
            new()
            {
                type = INPUT_KEYBOARD,
                u = new InputUnion
                {
                    ki = new KEYBDINPUT
                    {
                        wVk = vk,
                        wScan = 0,
                        dwFlags = KEYEVENTF_KEYUP,
                        time = 0,
                        dwExtraInfo = IntPtr.Zero
                    }
                }
            }
        };
        SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<INPUT>());
    }
}
