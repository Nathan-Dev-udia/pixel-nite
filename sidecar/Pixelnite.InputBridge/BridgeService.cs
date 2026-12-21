using System.Text.Json;
using System.Text.Json.Serialization;
using HidSharp;
using Nefarius.ViGEm.Client;
using Nefarius.ViGEm.Client.Exceptions;
using Nefarius.ViGEm.Client.Targets;
using Nefarius.ViGEm.Client.Targets.Xbox360;

namespace Pixelnite.InputBridge;

public sealed record ControllerTelemetry(
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("kind")] string Kind,
    [property: JsonPropertyName("batteryPercent")] int BatteryPercent,
    [property: JsonPropertyName("batteryLabel")] string BatteryLabel,
    [property: JsonPropertyName("isCharging")] bool IsCharging,
    [property: JsonPropertyName("isWired")] bool IsWired
);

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
    private readonly XInputMonitor _xinput = new();
    private readonly NavTracker _ds4Nav = new();
    private readonly NavTracker _xinputNav = new();
    private readonly object _gate = new();
    private readonly object _ds4StateGate = new();

    private CancellationTokenSource? _emulationCts;
    private Task? _emulationTask;
    private string _activeGameId = string.Empty;

    private CancellationTokenSource? _monitorCts;
    private Task? _monitorTask;
    private Task? _passiveDs4Task;
    private CancellationTokenSource? _passiveDs4Cts;

    private ControllerTelemetry? _latestDs4Telemetry;
    private bool _prevDs4PsPressed;
    private bool _emulationActive;
    private string _lastTelemetryJson = string.Empty;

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

    public void StartMonitor()
    {
        lock (_gate)
        {
            if (_monitorCts is not null)
                return;

            _monitorCts = new CancellationTokenSource();
            var token = _monitorCts.Token;
            _monitorTask = Task.Run(() => RunMonitorLoop(token), token);
            StartPassiveDs4Locked();
        }
    }

    public void Start(string gameId)
    {
        Stop();

        lock (_gate)
        {
            StopPassiveDs4Locked();
            _emulationActive = true;
            _activeGameId = gameId;
            _emulationCts = new CancellationTokenSource();
            var token = _emulationCts.Token;
            _emulationTask = Task.Run(() => RunEmulationLoop(gameId, token), token);
        }
    }

    public void Stop()
    {
        CancellationTokenSource? cts;
        Task? task;
        string gameId;
        bool wasActive;

        lock (_gate)
        {
            cts = _emulationCts;
            task = _emulationTask;
            gameId = _activeGameId;
            wasActive = _emulationActive;
            _emulationCts = null;
            _emulationTask = null;
            _activeGameId = string.Empty;
            _emulationActive = false;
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

            if (wasActive)
            {
                _emit(new
                {
                    type = "stopped",
                    gameId,
                    message = "Emulação de controle Xbox 360 encerrada"
                });
            }
        }

        lock (_gate)
        {
            if (_monitorCts is not null && !_emulationActive)
            {
                StartPassiveDs4Locked();
            }
        }
    }

    private void StartPassiveDs4Locked()
    {
        if (_passiveDs4Cts is not null || _emulationActive)
            return;

        _passiveDs4Cts = new CancellationTokenSource();
        var token = _passiveDs4Cts.Token;
        _passiveDs4Task = Task.Run(() => RunPassiveDs4Loop(token), token);
    }

    private void StopPassiveDs4Locked()
    {
        var cts = _passiveDs4Cts;
        var task = _passiveDs4Task;
        _passiveDs4Cts = null;
        _passiveDs4Task = null;

        if (cts is not null)
        {
            cts.Cancel();
            try
            {
                task?.Wait(TimeSpan.FromMilliseconds(800));
            }
            catch
            {
                // Ignored on cancellation
            }
            cts.Dispose();
        }
    }

    private async Task RunMonitorLoop(CancellationToken token)
    {
        long lastTelemetryTick = 0;

        while (!token.IsCancellationRequested)
        {
            try
            {
                if (!_emulationActive)
                {
                    var nav = _xinput.PollNavState();
                    _xinputNav.Update(
                        nav.Direction,
                        nav.Confirm,
                        nav.Back,
                        nav.Edit,
                        nav.Metadata,
                        nav.Home,
                        action => _emit(new
                        {
                            type = "nav",
                            action,
                            source = "xinput"
                        })
                    );
                }
                else if (_xinput.PollGuideButtonPressed())
                {
                    _emit(new
                    {
                        type = "home_pressed",
                        source = "xinput"
                    });
                }

                long now = Environment.TickCount64;
                if (now - lastTelemetryTick >= 2000)
                {
                    lastTelemetryTick = now;
                    EmitTelemetryIfChanged(force: false);
                }
            }
            catch
            {
                // Keep monitoring even if a transient API error occurs
            }

            try
            {
                await Task.Delay(50, token);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    private void EmitTelemetryIfChanged(bool force)
    {
        var list = new List<ControllerTelemetry>();

        ControllerTelemetry? ds4;
        lock (_ds4StateGate)
        {
            ds4 = _latestDs4Telemetry;
        }
        if (ds4 is not null)
        {
            list.Add(ds4);
        }

        list.AddRange(_xinput.GetConnectedControllers());

        string json = JsonSerializer.Serialize(list);
        if (force || json != _lastTelemetryJson)
        {
            _lastTelemetryJson = json;
            _emit(new
            {
                type = "telemetry",
                controllers = list
            });
        }
    }

    private async Task RunPassiveDs4Loop(CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            var devices = FindDs4Devices();
            if (devices.Count == 0)
            {
                UpdateDs4Telemetry(null);
                _prevDs4PsPressed = false;
                _ds4Nav.Reset();
                try
                {
                    await Task.Delay(1500, token);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
                continue;
            }

            var device = devices[0];
            string name = SafeName(device);
            try
            {
                using var stream = device.Open();
                stream.ReadTimeout = 200;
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

                    HandleDs4StateTelemetryOnly(name, state);
                    string? ds4Dir = ResolveDs4Direction(state);
                    _ds4Nav.Update(
                        ds4Dir,
                        state.Cross,
                        state.Circle,
                        state.Square,
                        state.Triangle,
                        state.Ps,
                        action => _emit(new
                        {
                            type = "nav",
                            action,
                            source = "ds4"
                        })
                    );
                }
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch
            {
                // Device disconnected or busy; wait and retry
                UpdateDs4Telemetry(null);
                _prevDs4PsPressed = false;
                _ds4Nav.Reset();
                try
                {
                    await Task.Delay(1000, token);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
            }
        }
    }

    private void RunEmulationLoop(string gameId, CancellationToken token)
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

        ViGEmClient? client = null;
        IXbox360Controller? pad = null;

        try
        {
            client = new ViGEmClient();
            pad = client.CreateXbox360Controller();
            pad.AutoSubmitReport = false;
            pad.Connect();
        }
        catch (VigemBusNotFoundException)
        {
            client?.Dispose();
            _emit(new
            {
                type = "error",
                gameId,
                message = "Driver ViGEmBus não encontrado. Instale o ViGEmBus para emular controle Xbox 360."
            });
            return;
        }
        catch (Exception ex)
        {
            client?.Dispose();
            _emit(new
            {
                type = "error",
                gameId,
                message = $"Falha ao iniciar ViGEmBus: {ex.Message}"
            });
            return;
        }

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

                HandleDs4StateTelemetryAndHome(name, state);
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
            client.Dispose();
        }
    }

    private void HandleDs4StateTelemetryAndHome(string name, Ds4State state)
    {
        if (state.Ps && !_prevDs4PsPressed)
        {
            _emit(new
            {
                type = "home_pressed",
                source = "ds4"
            });
        }
        _prevDs4PsPressed = state.Ps;

        string label = state.BatteryPercent >= 0
            ? (state.IsCharging ? $"{state.BatteryPercent}% (Carregando)" : $"{state.BatteryPercent}%")
            : "Desconhecida";

        UpdateDs4Telemetry(new ControllerTelemetry(
            Name: name,
            Kind: "ds4",
            BatteryPercent: state.BatteryPercent,
            BatteryLabel: label,
            IsCharging: state.IsCharging,
            IsWired: state.IsCharging
        ));
    }

    private void HandleDs4StateTelemetryOnly(string name, Ds4State state)
    {
        _prevDs4PsPressed = state.Ps;

        string label = state.BatteryPercent >= 0
            ? (state.IsCharging ? $"{state.BatteryPercent}% (Carregando)" : $"{state.BatteryPercent}%")
            : "Desconhecida";

        UpdateDs4Telemetry(new ControllerTelemetry(
            Name: name,
            Kind: "ds4",
            BatteryPercent: state.BatteryPercent,
            BatteryLabel: label,
            IsCharging: state.IsCharging,
            IsWired: state.IsCharging
        ));
    }

    private static string? ResolveDs4Direction(Ds4State s)
    {
        if (s.DPad is 0) return "up";
        if (s.DPad is 2) return "right";
        if (s.DPad is 4) return "down";
        if (s.DPad is 6) return "left";
        if (s.DPad is 1 or 7) return "up";
        if (s.DPad is 3 or 5) return "down";

        if (s.LeftY < 64) return "up";
        if (s.LeftY > 192) return "down";
        if (s.LeftX < 64) return "left";
        if (s.LeftX > 192) return "right";
        return null;
    }

    private void UpdateDs4Telemetry(ControllerTelemetry? telemetry)
    {
        lock (_ds4StateGate)
        {
            _latestDs4Telemetry = telemetry;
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
        if (KnownDs4VendorIds.Contains(device.VendorID) && KnownDs4ProductIds.Contains(device.ProductID))
        {
            return "DualShock 4";
        }
        return $"HID {device.VendorID:X4}:{device.ProductID:X4}";
    }

    public void Dispose()
    {
        Stop();

        CancellationTokenSource? mCts;
        Task? mTask;
        lock (_gate)
        {
            StopPassiveDs4Locked();
            mCts = _monitorCts;
            mTask = _monitorTask;
            _monitorCts = null;
            _monitorTask = null;
        }

        if (mCts is not null)
        {
            mCts.Cancel();
            try
            {
                mTask?.Wait(TimeSpan.FromSeconds(2));
            }
            catch
            {
                // Ignored on cancellation
            }
            mCts.Dispose();
        }
    }
}
