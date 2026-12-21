using HidSharp;
using Nefarius.ViGEm.Client;
using Nefarius.ViGEm.Client.Targets;
using Nefarius.ViGEm.Client.Targets.Xbox360;

namespace Pixelnite.InputBridge;

public sealed class BridgeService : IDisposable
{
    private static readonly int[] KnownDs4VendorIds = { 0x054C };
    private static readonly int[] KnownDs4ProductIds =
    {
        0x05C4, // DS4 v1
        0x09CC, // DS4 v2
        0x0BA0, // Sony Wireless Adaptor
    };

    private readonly Action<object> _emit;
    private readonly object _gate = new();
    private CancellationTokenSource? _cts;
    private Task? _workerTask;
    private string _activeGameId = string.Empty;

    public BridgeService(Action<object> emit)
    {
        _emit = emit;
    }

    public IReadOnlyList<HidDevice> FindDs4Devices()
    {
        return DeviceList.Local.GetHidDevices()
            .Where(d =>
            {
                bool matchesIds =
                    KnownDs4VendorIds.Contains(d.VendorID) &&
                    KnownDs4ProductIds.Contains(d.ProductID);

                if (matchesIds) return true;

                // Fallback for third-party controllers exposing themselves as Wireless Controller / DS4
                try
                {
                    string product = d.GetProductName() ?? string.Empty;
                    return product.Contains("Wireless Controller", StringComparison.OrdinalIgnoreCase)
                        || product.Contains("DualShock 4", StringComparison.OrdinalIgnoreCase)
                        || product.Contains("PS4", StringComparison.OrdinalIgnoreCase);
                }
                catch
                {
                    return false;
                }
            })
            .ToList();
    }

    public void Start(string gameId)
    {
        Stop();

        lock (_gate)
        {
            _activeGameId = gameId;
            _cts = new CancellationTokenSource();
            var token = _cts.Token;
            _workerTask = Task.Run(() => RunLoop(gameId, token), token);
        }
    }

    public void Stop()
    {
        CancellationTokenSource? cts;
        Task? task;
        string gameId;

        lock (_gate)
        {
            cts = _cts;
            task = _workerTask;
            gameId = _activeGameId;
            _cts = null;
            _workerTask = null;
            _activeGameId = string.Empty;
        }

        if (cts is not null)
        {
            cts.Cancel();
            try
            {
                task?.Wait(TimeSpan.FromSeconds(2));
            }
            catch
            {
                // Ignored on cancellation
            }
            cts.Dispose();

            _emit(new
            {
                type = "stopped",
                gameId,
                message = "Emulação de controle Xbox 360 encerrada"
            });
        }
    }

    private void RunLoop(string gameId, CancellationToken token)
    {
        var devices = FindDs4Devices();
        if (devices.Count == 0)
        {
            _emit(new
            {
                type = "warning",
                gameId,
                message = "Nenhum controle PS4/DualShock 4 detectado (GameSir/XInput não precisa de emulação)."
            });
            return;
        }

        var device = devices[0];
        string name = SafeName(device);

        using var client = new ViGEmClient();
        var pad = client.CreateXbox360Controller();
        pad.AutoSubmitReport = false;
        pad.Connect();

        _emit(new
        {
            type = "started",
            gameId,
            controller = name,
            message = $"Emulando '{name}' como controle Xbox 360"
        });

        try
        {
            using var stream = device.Open();
            stream.ReadTimeout = 250;
            var buffer = new byte[device.GetMaxInputReportLength()];

            while (!token.IsCancellationRequested)
            {
                int read;
                try
                {
                    read = stream.Read(buffer, 0, buffer.Length);
                }
                catch (TimeoutException)
                {
                    continue;
                }

                if (read <= 0) continue;

                if (!Ds4State.TryParse(buffer.AsSpan(0, read), out var state))
                    continue;

                ApplyToXbox360(pad, state);
                pad.SubmitReport();
            }
        }
        catch (OperationCanceledException)
        {
            // Normal shutdown
        }
        catch (Exception ex)
        {
            _emit(new
            {
                type = "error",
                gameId,
                message = $"Erro ao ler controle '{name}': {ex.Message}"
            });
        }
        finally
        {
            try
            {
                pad.ResetReport();
                pad.SubmitReport();
                pad.Disconnect();
            }
            catch
            {
                // Ignore disconnect race on exit
            }
        }
    }

    private static void ApplyToXbox360(IXbox360Controller pad, Ds4State s)
    {
        pad.ResetReport();

        // Face buttons (PS -> Xbox)
        pad.SetButtonState(Xbox360Button.A, s.Cross);
        pad.SetButtonState(Xbox360Button.B, s.Circle);
        pad.SetButtonState(Xbox360Button.X, s.Square);
        pad.SetButtonState(Xbox360Button.Y, s.Triangle);

        // Shoulders & menu
        pad.SetButtonState(Xbox360Button.LeftShoulder, s.L1);
        pad.SetButtonState(Xbox360Button.RightShoulder, s.R1);
        pad.SetButtonState(Xbox360Button.Back, s.Share);
        pad.SetButtonState(Xbox360Button.Start, s.Options);
        pad.SetButtonState(Xbox360Button.LeftThumb, s.L3);
        pad.SetButtonState(Xbox360Button.RightThumb, s.R3);
        pad.SetButtonState(Xbox360Button.Guide, s.Ps);

        // D-pad (0=N, 1=NE, 2=E, 3=SE, 4=S, 5=SW, 6=W, 7=NW, 8=neutral)
        bool up = s.DPad is 0 or 1 or 7;
        bool right = s.DPad is 1 or 2 or 3;
        bool down = s.DPad is 3 or 4 or 5;
        bool left = s.DPad is 5 or 6 or 7;
        pad.SetButtonState(Xbox360Button.Up, up);
        pad.SetButtonState(Xbox360Button.Right, right);
        pad.SetButtonState(Xbox360Button.Down, down);
        pad.SetButtonState(Xbox360Button.Left, left);

        // Analog triggers
        pad.SetSliderValue(Xbox360Slider.LeftTrigger, s.L2Trigger > 0 ? s.L2Trigger : (byte)(s.L2 ? 255 : 0));
        pad.SetSliderValue(Xbox360Slider.RightTrigger, s.R2Trigger > 0 ? s.R2Trigger : (byte)(s.R2 ? 255 : 0));

        // Analog sticks (Xbox Y axis is inverted relative to HID)
        pad.SetAxisValue(Xbox360Axis.LeftThumbX, Ds4State.AxisToShort(s.LeftX));
        pad.SetAxisValue(Xbox360Axis.LeftThumbY, Ds4State.AxisToShort(s.LeftY, invertY: true));
        pad.SetAxisValue(Xbox360Axis.RightThumbX, Ds4State.AxisToShort(s.RightX));
        pad.SetAxisValue(Xbox360Axis.RightThumbY, Ds4State.AxisToShort(s.RightY, invertY: true));
    }

    public static string SafeName(HidDevice device)
    {
        try
        {
            var n = device.GetProductName();
            if (!string.IsNullOrWhiteSpace(n)) return n.Trim();
        }
        catch
        {
            // Fallback below
        }
        return $"HID {device.VendorID:X4}:{device.ProductID:X4}";
    }

    public void Dispose()
    {
        Stop();
    }
}
