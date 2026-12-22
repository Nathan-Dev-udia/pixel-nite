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

    public static (short X, short Y) ApplyStickDeadzone(byte rawX, byte rawY, int deadzonePercent, bool invertY = false)
    {
        double nx = (rawX - 128) / 128.0;
        double ny = (rawY - 128) / 128.0;
        if (invertY)
            ny = -ny;

        double dz = Math.Clamp(deadzonePercent, 0, 45) / 100.0;
        if (dz > 0)
        {
            double mag = Math.Sqrt(nx * nx + ny * ny);
            if (mag <= dz || mag < 1e-6)
                return (0, 0);

            double rescaled = Math.Min(1.0, (mag - dz) / (1.0 - dz));
            nx = (nx / mag) * rescaled;
            ny = (ny / mag) * rescaled;
        }

        short sx = (short)Math.Clamp((int)Math.Round(nx * short.MaxValue), short.MinValue, short.MaxValue);
        short sy = (short)Math.Clamp((int)Math.Round(ny * short.MaxValue), short.MinValue, short.MaxValue);
        return (sx, sy);
    }

    public static byte ApplyTriggerDeadzone(byte raw, int deadzonePercent)
    {
        double dz = Math.Clamp(deadzonePercent, 0, 40) / 100.0;
        if (dz <= 0)
            return raw;

        double norm = raw / 255.0;
        if (norm <= dz)
            return 0;

        double rescaled = Math.Min(1.0, (norm - dz) / (1.0 - dz));
        return (byte)Math.Clamp((int)Math.Round(rescaled * 255.0), 0, 255);
    }

    private static byte GammaCorrect(byte channel)
    {
        if (channel == 0)
            return 0;
        return (byte)Math.Clamp((int)Math.Round(Math.Pow(channel / 255.0, 2.4) * 255.0), 1, 255);
    }

    public static byte[] BuildLightbarReport(bool isBluetooth, byte r, byte g, byte b)
    {
        r = GammaCorrect(r);
        g = GammaCorrect(g);
        b = GammaCorrect(b);

        if (!isBluetooth)
        {
            var usb = new byte[32];
            usb[0] = 0x05;
            usb[1] = 0x07; // enable rumble + lightbar + flash clear
            usb[6] = r;
            usb[7] = g;
            usb[8] = b;
            return usb;
        }

        var bt = new byte[78];
        bt[0] = 0x11;
        bt[1] = 0xC0;
        bt[2] = 0x00;
        bt[3] = 0x07; // enable rumble + lightbar + flash clear
        bt[8] = r;
        bt[9] = g;
        bt[10] = b;

        uint crc = ComputeDs4BtCrc32(bt.AsSpan(0, 74));
        bt[74] = (byte)(crc & 0xFF);
        bt[75] = (byte)((crc >> 8) & 0xFF);
        bt[76] = (byte)((crc >> 16) & 0xFF);
        bt[77] = (byte)((crc >> 24) & 0xFF);
        return bt;
    }

    private static uint ComputeDs4BtCrc32(ReadOnlySpan<byte> payload)
    {
        const uint poly = 0xEDB88320u;
        uint crc = 0xFFFFFFFFu;

        // Seed with Bluetooth HID output report header byte (0xA2)
        crc = UpdateCrc32(crc, 0xA2, poly);
        for (int i = 0; i < payload.Length; i++)
        {
            crc = UpdateCrc32(crc, payload[i], poly);
        }
        return ~crc;
    }

    private static uint UpdateCrc32(uint crc, byte b, uint poly)
    {
        crc ^= b;
        for (int bit = 0; bit < 8; bit++)
        {
            crc = (crc & 1) != 0 ? (crc >> 1) ^ poly : crc >> 1;
        }
        return crc;
    }
}

public sealed record ControllerConfig(
    string LightbarMode = "static",
    string LightbarColor = "#3b82f6",
    int LeftStickDeadzone = 8,
    int RightStickDeadzone = 8,
    int TriggerDeadzone = 5,
    bool InvertLeftY = false,
    bool InvertRightY = false,
    bool SwapFaceButtons = false
);
