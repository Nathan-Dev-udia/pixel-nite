using System.Runtime.InteropServices;

namespace Pixelnite.InputBridge;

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

    private const ushort XINPUT_GAMEPAD_GUIDE = 0x0400;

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
