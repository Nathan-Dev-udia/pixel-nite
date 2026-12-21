namespace Pixelnite.InputBridge;

public readonly struct Ds4State
{
    public byte LeftX { get; init; }
    public byte LeftY { get; init; }
    public byte RightX { get; init; }
    public byte RightY { get; init; }
    public byte L2Trigger { get; init; }
    public byte R2Trigger { get; init; }

    public byte DPad { get; init; } // 0..7 clockwise from N, 8 = neutral

    public bool Square { get; init; }
    public bool Cross { get; init; }
    public bool Circle { get; init; }
    public bool Triangle { get; init; }

    public bool L1 { get; init; }
    public bool R1 { get; init; }
    public bool L2 { get; init; }
    public bool R2 { get; init; }
    public bool Share { get; init; }
    public bool Options { get; init; }
    public bool L3 { get; init; }
    public bool R3 { get; init; }
    public bool Ps { get; init; }
    public bool Touchpad { get; init; }

    public int BatteryPercent { get; init; }
    public bool IsCharging { get; init; }

    public static bool TryParse(ReadOnlySpan<byte> report, out Ds4State state)
    {
        state = default;
        if (report.Length < 10)
            return false;

        // USB input report ID 0x01 starts sticks at offset 1.
        // Bluetooth full input report ID 0x11 starts sticks at offset 3.
        int offset;
        if (report[0] == 0x01)
        {
            offset = 1;
        }
        else if (report[0] == 0x11 && report.Length >= 12)
        {
            offset = 3;
        }
        else
        {
            return false;
        }

        byte faceAndDpad = report[offset + 4];
        byte shoulders = report[offset + 5];
        byte special = report[offset + 6];

        int batteryPercent = -1;
        bool isCharging = false;
        if (report.Length > offset + 29)
        {
            byte batteryByte = report[offset + 29];
            bool cableConnected = (batteryByte & 0x10) != 0;
            int rawLevel = batteryByte & 0x0F;
            batteryPercent = cableConnected
                ? Math.Clamp(rawLevel * 10, 0, 100)
                : Math.Clamp((rawLevel + 1) * 10, 0, 100);
            isCharging = cableConnected;
        }

        state = new Ds4State
        {
            LeftX = report[offset + 0],
            LeftY = report[offset + 1],
            RightX = report[offset + 2],
            RightY = report[offset + 3],
            DPad = (byte)(faceAndDpad & 0x0F),
            Square = (faceAndDpad & 0x10) != 0,
            Cross = (faceAndDpad & 0x20) != 0,
            Circle = (faceAndDpad & 0x40) != 0,
            Triangle = (faceAndDpad & 0x80) != 0,
            L1 = (shoulders & 0x01) != 0,
            R1 = (shoulders & 0x02) != 0,
            L2 = (shoulders & 0x04) != 0,
            R2 = (shoulders & 0x08) != 0,
            Share = (shoulders & 0x10) != 0,
            Options = (shoulders & 0x20) != 0,
            L3 = (shoulders & 0x40) != 0,
            R3 = (shoulders & 0x80) != 0,
            Ps = (special & 0x01) != 0,
            Touchpad = (special & 0x02) != 0,
            L2Trigger = report[offset + 7],
            R2Trigger = report[offset + 8],
            BatteryPercent = batteryPercent,
            IsCharging = isCharging,
        };
        return true;
    }

    public static short AxisToShort(byte value, bool invertY = false)
    {
        // Map 0..255 to -32768..32767
        int centered = value - 128; // -128..127
        if (invertY)
            centered = -centered;

        int scaled = centered * 256;
        if (scaled > short.MaxValue) return short.MaxValue;
        if (scaled < short.MinValue) return short.MinValue;
        return (short)scaled;
    }
}
