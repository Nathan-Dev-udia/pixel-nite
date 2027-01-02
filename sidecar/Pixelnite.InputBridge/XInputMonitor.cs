using System.Runtime.InteropServices;

namespace Pixelnite.InputBridge;

public readonly struct XInputRawState
{
    public bool Connected { get; init; }
    public short ThumbLX { get; init; }
    public short ThumbLY { get; init; }
    public short ThumbRX { get; init; }
    public short ThumbRY { get; init; }
    public bool DPadUp { get; init; }
    public bool DPadDown { get; init; }
    public bool DPadLeft { get; init; }
    public bool DPadRight { get; init; }
    public bool A { get; init; }
    public bool B { get; init; }
    public bool X { get; init; }
    public bool Y { get; init; }
    public bool LB { get; init; }
    public bool RB { get; init; }
    public bool Start { get; init; }
    public bool Guide { get; init; }
}

public readonly struct XInputNavState
{
    public string? Direction { get; init; }
    public bool Confirm { get; init; }
    public bool Back { get; init; }
    public bool Edit { get; init; }
    public bool Metadata { get; init; }
    public bool Home { get; init; }
    public bool PrevTab { get; init; }
    public bool NextTab { get; init; }
    public bool Options { get; init; }
    public string? RightScroll { get; init; }
}

public sealed class XInputMonitor
{
    private const uint ERROR_SUCCESS = 0;
    private const byte BATTERY_DEVTYPE_GAMEPAD = 0x00;

    private const byte BATTERY_TYPE_DISCONNECTED = 0x00;
    private const byte BATTERY_TYPE_WIRED = 0x01;
    private const byte BATTERY_TYPE_ALKALINE = 0x02;
    private const byte BATTERY_TYPE_NIMH = 0x03;

    private const byte BATTERY_LEVEL_EMPTY = 0x00;
    private const byte BATTERY_LEVEL_LOW = 0x01;
    private const byte BATTERY_LEVEL_MEDIUM = 0x02;
    private const byte BATTERY_LEVEL_FULL = 0x03;

    private const ushort XINPUT_GAMEPAD_DPAD_UP = 0x0001;
    private const ushort XINPUT_GAMEPAD_DPAD_DOWN = 0x0002;
    private const ushort XINPUT_GAMEPAD_DPAD_LEFT = 0x0004;
    private const ushort XINPUT_GAMEPAD_DPAD_RIGHT = 0x0008;
    private const ushort XINPUT_GAMEPAD_START = 0x0010;
    private const ushort XINPUT_GAMEPAD_LEFT_SHOULDER = 0x0100;
    private const ushort XINPUT_GAMEPAD_RIGHT_SHOULDER = 0x0200;
    private const ushort XINPUT_GAMEPAD_GUIDE = 0x0400;
    private const ushort XINPUT_GAMEPAD_A = 0x1000;
    private const ushort XINPUT_GAMEPAD_B = 0x2000;
    private const ushort XINPUT_GAMEPAD_X = 0x4000;
    private const ushort XINPUT_GAMEPAD_Y = 0x8000;

    private const short STICK_THRESHOLD = 18000;

    [StructLayout(LayoutKind.Sequential)]
    private struct XINPUT_BATTERY_INFORMATION
    {
        public byte BatteryType;
        public byte BatteryLevel;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct XINPUT_GAMEPAD
    {
        public ushort wButtons;
        public byte bLeftTrigger;
        public byte bRightTrigger;
        public short sThumbLX;
        public short sThumbLY;
        public short sThumbRX;
        public short sThumbRY;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct XINPUT_STATE
    {
        public uint dwPacketNumber;
        public XINPUT_GAMEPAD Gamepad;
    }

    [DllImport("xinput1_4.dll", EntryPoint = "XInputGetBatteryInformation")]
    private static extern uint XInputGetBatteryInformation(
        uint dwUserIndex,
        byte devType,
        out XINPUT_BATTERY_INFORMATION pBatteryInformation);

    [DllImport("xinput1_4.dll", EntryPoint = "#100")]
    private static extern uint XInputGetStateEx(
        uint dwUserIndex,
        out XINPUT_STATE pState);

    private readonly bool[] _prevGuidePressed = new bool[4];
    private bool _stateExUnavailable;

    public List<ControllerTelemetry> GetConnectedControllers()
    {
        var result = new List<ControllerTelemetry>();

        for (uint i = 0; i < 4; i++)
        {
            bool connected = TryGetState(i, out _);
            if (!connected)
            {
                continue;
            }

            int batteryPercent = -1;
            string batteryLabel = "Desconhecida";
            bool isWired = false;

            try
            {
                if (XInputGetBatteryInformation(i, BATTERY_DEVTYPE_GAMEPAD, out var info) == ERROR_SUCCESS)
                {
                    switch (info.BatteryType)
                    {
                        case BATTERY_TYPE_DISCONNECTED:
                            continue;
                        case BATTERY_TYPE_WIRED:
                            isWired = true;
                            batteryPercent = 100;
                            batteryLabel = "Com fio";
                            break;
                        case BATTERY_TYPE_ALKALINE:
                        case BATTERY_TYPE_NIMH:
                            (batteryPercent, batteryLabel) = MapBatteryLevel(info.BatteryLevel);
                            break;
                        default:
                            batteryPercent = -1;
                            batteryLabel = "Desconhecida";
                            break;
                    }
                }
            }
            catch
            {
                // Keep defaults if battery API fails
            }

            result.Add(new ControllerTelemetry(
                Name: $"Xbox / XInput #{i + 1}",
                Kind: "xinput",
                BatteryPercent: batteryPercent,
                BatteryLabel: batteryLabel,
                IsCharging: false,
                IsWired: isWired
            ));
        }

        return result;
    }

    public XInputNavState PollNavState()
    {
        string? dir = null;
        bool confirm = false;
        bool back = false;
        bool edit = false;
        bool metadata = false;
        bool home = false;
        bool prevTab = false;
        bool nextTab = false;
        bool options = false;
        string? rightScroll = null;

        for (uint i = 0; i < 4; i++)
        {
            if (!TryGetState(i, out var state))
                continue;

            var g = state.Gamepad;
            ushort b = g.wButtons;

            if (dir is null)
            {
                if ((b & XINPUT_GAMEPAD_DPAD_UP) != 0 || g.sThumbLY > STICK_THRESHOLD) dir = "up";
                else if ((b & XINPUT_GAMEPAD_DPAD_DOWN) != 0 || g.sThumbLY < -STICK_THRESHOLD) dir = "down";
                else if ((b & XINPUT_GAMEPAD_DPAD_LEFT) != 0 || g.sThumbLX < -STICK_THRESHOLD) dir = "left";
                else if ((b & XINPUT_GAMEPAD_DPAD_RIGHT) != 0 || g.sThumbLX > STICK_THRESHOLD) dir = "right";
            }

            if (rightScroll is null)
            {
                if (g.sThumbRY > STICK_THRESHOLD) rightScroll = "scroll_up";
                else if (g.sThumbRY < -STICK_THRESHOLD) rightScroll = "scroll_down";
            }

            if ((b & XINPUT_GAMEPAD_A) != 0) confirm = true;
            if ((b & XINPUT_GAMEPAD_B) != 0) back = true;
            if ((b & XINPUT_GAMEPAD_X) != 0) edit = true;
            if ((b & XINPUT_GAMEPAD_Y) != 0) metadata = true;
            if ((b & XINPUT_GAMEPAD_GUIDE) != 0) home = true;
            if ((b & XINPUT_GAMEPAD_LEFT_SHOULDER) != 0) prevTab = true;
            if ((b & XINPUT_GAMEPAD_RIGHT_SHOULDER) != 0) nextTab = true;
            if ((b & XINPUT_GAMEPAD_START) != 0) options = true;
        }

        return new XInputNavState
        {
            Direction = dir,
            Confirm = confirm,
            Back = back,
            Edit = edit,
            Metadata = metadata,
            Home = home,
            PrevTab = prevTab,
            NextTab = nextTab,
            Options = options,
            RightScroll = rightScroll,
        };
    }

    public bool PollRawState(out XInputRawState raw)
    {
        for (uint i = 0; i < 4; i++)
        {
            if (!TryGetState(i, out var state))
                continue;

            var g = state.Gamepad;
            ushort b = g.wButtons;
            raw = new XInputRawState
            {
                Connected = true,
                ThumbLX = g.sThumbLX,
                ThumbLY = g.sThumbLY,
                ThumbRX = g.sThumbRX,
                ThumbRY = g.sThumbRY,
                DPadUp = (b & XINPUT_GAMEPAD_DPAD_UP) != 0,
                DPadDown = (b & XINPUT_GAMEPAD_DPAD_DOWN) != 0,
                DPadLeft = (b & XINPUT_GAMEPAD_DPAD_LEFT) != 0,
                DPadRight = (b & XINPUT_GAMEPAD_DPAD_RIGHT) != 0,
                A = (b & XINPUT_GAMEPAD_A) != 0,
                B = (b & XINPUT_GAMEPAD_B) != 0,
                X = (b & XINPUT_GAMEPAD_X) != 0,
                Y = (b & XINPUT_GAMEPAD_Y) != 0,
                LB = (b & XINPUT_GAMEPAD_LEFT_SHOULDER) != 0,
                RB = (b & XINPUT_GAMEPAD_RIGHT_SHOULDER) != 0,
                Start = (b & XINPUT_GAMEPAD_START) != 0,
                Guide = (b & XINPUT_GAMEPAD_GUIDE) != 0,
            };
            return true;
        }

        raw = default;
        return false;
    }

    public bool IsGuideButtonDown()
    {
        for (uint i = 0; i < 4; i++)
        {
            if (TryGetState(i, out var state) &&
                (state.Gamepad.wButtons & XINPUT_GAMEPAD_GUIDE) != 0)
            {
                return true;
            }
        }
        return false;
    }

    public bool PollGuideButtonPressed()
    {
        bool risingEdge = false;

        for (uint i = 0; i < 4; i++)
        {
            bool pressed = false;
            if (TryGetState(i, out var state))
            {
                pressed = (state.Gamepad.wButtons & XINPUT_GAMEPAD_GUIDE) != 0;
            }

            if (pressed && !_prevGuidePressed[i])
            {
                risingEdge = true;
            }
            _prevGuidePressed[i] = pressed;
        }

        return risingEdge;
    }

    private bool TryGetState(uint userIndex, out XINPUT_STATE state)
    {
        state = default;
        if (_stateExUnavailable)
            return false;

        try
        {
            return XInputGetStateEx(userIndex, out state) == ERROR_SUCCESS;
        }
        catch (EntryPointNotFoundException)
        {
            _stateExUnavailable = true;
            return false;
        }
        catch (DllNotFoundException)
        {
            _stateExUnavailable = true;
            return false;
        }
        catch
        {
            return false;
        }
    }

    private static (int Percent, string Label) MapBatteryLevel(byte level) => level switch
    {
        BATTERY_LEVEL_EMPTY => (5, "Crítica"),
        BATTERY_LEVEL_LOW => (25, "Baixa"),
        BATTERY_LEVEL_MEDIUM => (65, "Média"),
        BATTERY_LEVEL_FULL => (100, "Cheia"),
        _ => (-1, "Desconhecida"),
    };
}
