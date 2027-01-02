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
    private readonly MediaInputController _mediaInput = new();
    private readonly NavTracker _ds4Nav = new();
    private readonly NavTracker _xinputNav = new();
    private readonly HomeButtonTracker _ds4Home = new();
    private readonly HomeButtonTracker _xinputHome = new();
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
    private volatile bool _mediaModeActive;
    private string _lastTelemetryJson = string.Empty;
    private ControllerConfig _config = new();
    private bool _lightbarDirty = true;

    public BridgeService(Action<object> emit)
    {
        _emit = emit;
    }

    public void UpdateConfig(ControllerConfig cfg)
    {
        lock (_ds4StateGate)
        {
            _config = cfg;
            _lightbarDirty = true;
        }
    }

    private ControllerConfig GetConfigSnapshot()
    {
        lock (_ds4StateGate)
        {
            return _config;
        }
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

    public void SetMediaMode(bool enabled)
    {
        _mediaModeActive = enabled;
        if (!enabled)
        {
            _mediaInput.Reset();
            _ds4Nav.Reset();
            _xinputNav.Reset();
        }
    }

    public void Start(string gameId)
    {
        SetMediaMode(false);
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
                bool mediaTick = false;
                if (!_emulationActive)
                {
                    if (_mediaModeActive)
                    {
                        mediaTick = true;
                        bool connected = _xinput.PollRawState(out var raw);
                        _xinputHome.Update(raw.Guide, type => _emit(new
                        {
                            type,
                            source = "xinput"
                        }));
                        if (connected)
                        {
                            _mediaInput.UpdateXInput(raw, GetConfigSnapshot());
                        }
                    }
                    else
                    {
                        var nav = _xinput.PollNavState();
                        _xinputHome.Update(nav.Home, type => _emit(new
                        {
                            type,
                            source = "xinput"
                        }));
                        _xinputNav.Update(
                            nav.Direction,
                            nav.Confirm,
                            nav.Back,
                            nav.Edit,
                            nav.Metadata,
                            nav.Home,
                            nav.PrevTab,
                            nav.NextTab,
                            nav.Options,
                            action => _emit(new
                            {
                                type = "nav",
                                action,
                                source = "xinput"
                            }),
                            nav.RightScroll
                        );
                    }
                }
                else
                {
                    _xinputHome.Update(_xinput.IsGuideButtonDown(), type => _emit(new
                    {
                        type,
                        source = "xinput"
                    }));
                }

                long now = Environment.TickCount64;
                if (now - lastTelemetryTick >= 2000)
                {
                    lastTelemetryTick = now;
                    EmitTelemetryIfChanged(force: false);
                }

                int delayMs = _emulationActive ? 80 : (mediaTick ? 16 : 50);
                await Task.Delay(delayMs, token);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch
            {
                // Keep monitoring even if a transient API error occurs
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

    private static bool TryOpenActiveDs4(
        IReadOnlyList<HidDevice> devices,
        CancellationToken token,
        out HidDevice? activeDevice,
        out HidStream? activeStream,
        out Ds4State firstState,
        out bool firstIsBt)
    {
        activeDevice = null;
        activeStream = null;
        firstState = default;
        firstIsBt = false;

        foreach (var device in devices)
        {
            if (token.IsCancellationRequested)
                return false;

            HidStream? stream = null;
            try
            {
                stream = device.Open();
                stream.ReadTimeout = 180;

                int maxLen = device.GetMaxInputReportLength();
                if (maxLen > 64)
                {
                    // Best-effort feature report read to switch Bluetooth DS4 v1 (0x05C4) into full 0x11 report mode
                    try
                    {
                        var feat = new byte[37];
                        feat[0] = 0x02;
                        stream.GetFeature(feat);
                    }
                    catch
                    {
                        // Ignored on clones or devices that do not require/support feature 0x02
                    }
                }

                var buffer = new byte[Math.Max(maxLen, 78)];
                long deadline = Environment.TickCount64 + 350;
                for (int attempt = 0; attempt < 3 && !token.IsCancellationRequested; attempt++)
                {
                    int read;
                    try
                    {
                        read = stream.Read(buffer, 0, Math.Min(maxLen, buffer.Length));
                    }
                    catch (TimeoutException)
                    {
                        if (Environment.TickCount64 >= deadline)
                            break;
                        continue;
                    }

                    if (read > 0 && Ds4State.TryParse(buffer.AsSpan(0, read), out var parsed))
                    {
                        activeDevice = device;
                        activeStream = stream;
                        firstState = parsed;
                        firstIsBt = buffer[0] == 0x11;
                        return true;
                    }
                }
            }
            catch
            {
                // Device is asleep, unavailable, or disconnected; try the next paired device
            }

            stream?.Dispose();
        }

        return false;
    }

    private async Task RunPassiveDs4Loop(CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            var devices = FindDs4Devices();
            if (devices.Count == 0 ||
                !TryOpenActiveDs4(devices, token, out var device, out var stream, out var firstState, out var firstIsBt) ||
                device is null || stream is null)
            {
                UpdateDs4Telemetry(null);
                _prevDs4PsPressed = false;
                _ds4Home.Reset();
                _ds4Nav.Reset();
                try
                {
                    await Task.Delay(800, token);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
                continue;
            }

            string name = SafeName(device);
            try
            {
                using (stream)
                {
                    stream.ReadTimeout = 200;
                    var buffer = new byte[device.GetMaxInputReportLength()];
                    (byte r, byte g, byte b)? lastRgb = null;
                    long lastPacketAt = Environment.TickCount64;
                    long lastHousekeepAt = lastPacketAt;

                    HandleDs4StateTelemetryOnly(name, firstState);
                    TryApplyLightbar(stream, firstIsBt, firstState.BatteryPercent, firstState.IsCharging, ref lastRgb);
                    string? firstDir = ResolveDs4Direction(firstState);
                    _ds4Nav.Update(
                        firstDir,
                        firstState.Cross,
                        firstState.Circle,
                        firstState.Square,
                        firstState.Triangle,
                        firstState.Ps,
                        firstState.L1,
                        firstState.R1,
                        firstState.Options,
                        action => _emit(new
                        {
                            type = "nav",
                            action,
                            source = "ds4"
                        }),
                        ResolveDs4RightScroll(firstState)
                    );

                    while (!token.IsCancellationRequested)
                    {
                        int read;
                        try
                        {
                            read = stream.Read(buffer, 0, buffer.Length);
                        }
                        catch (TimeoutException)
                        {
                            if (Environment.TickCount64 - lastPacketAt > 2500)
                                break;
                            continue;
                        }

                        if (read <= 0) continue;
                        if (!Ds4State.TryParse(buffer.AsSpan(0, read), out var state))
                            continue;

                        lastPacketAt = Environment.TickCount64;
                        if (lastPacketAt - lastHousekeepAt >= 1000)
                        {
                            lastHousekeepAt = lastPacketAt;
                            HandleDs4StateTelemetryOnly(name, state);
                            TryApplyLightbar(stream, buffer[0] == 0x11, state.BatteryPercent, state.IsCharging, ref lastRgb);
                        }
                        else
                        {
                            _ds4Home.Update(state.Ps, type => _emit(new
                            {
                                type,
                                source = "ds4"
                            }));
                        }
                        if (_mediaModeActive)
                        {
                            _mediaInput.UpdateDs4(state, GetConfigSnapshot());
                        }
                        else
                        {
                            string? ds4Dir = ResolveDs4Direction(state);
                            _ds4Nav.Update(
                                ds4Dir,
                                state.Cross,
                                state.Circle,
                                state.Square,
                                state.Triangle,
                                state.Ps,
                                state.L1,
                                state.R1,
                                state.Options,
                                action => _emit(new
                                {
                                    type = "nav",
                                    action,
                                    source = "ds4"
                                }),
                                ResolveDs4RightScroll(state)
                            );
                        }
                    }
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
                _ds4Home.Reset();
                _ds4Nav.Reset();
                try
                {
                    await Task.Delay(800, token);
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
        ViGEmClient? client = null;
        IXbox360Controller? pad = null;
        bool waitingNotified = false;
        bool everConnected = false;

        try
        {
            while (!token.IsCancellationRequested)
            {
                var devices = FindDs4Devices();
                if (devices.Count == 0 ||
                    !TryOpenActiveDs4(devices, token, out var device, out var stream, out var firstState, out var firstIsBt) ||
                    device is null || stream is null)
                {
                    if (pad is not null)
                    {
                        try
                        {
                            pad.ResetReport();
                            pad.SubmitReport();
                        }
                        catch
                        {
                            // Ignore reset race while waiting for reconnect
                        }
                    }

                    UpdateDs4Telemetry(null);
                    _prevDs4PsPressed = false;
                    _ds4Home.Reset();
                    _ds4Nav.Reset();

                    if (!waitingNotified)
                    {
                        waitingNotified = true;
                        _emit(new
                        {
                            type = "warning",
                            gameId,
                            message = everConnected
                                ? "Controle desconectado. Aguardando reconexão automática..."
                                : "Nenhum controle PS4/DualShock 4 ativo detectado. Aguardando conexão (GameSir/XInput não precisa de emulação)."
                        });
                    }

                    if (token.WaitHandle.WaitOne(600))
                        break;
                    continue;
                }

                string name = SafeName(device);

                if (pad is null)
                {
                    try
                    {
                        client = new ViGEmClient();
                        pad = client.CreateXbox360Controller();
                        pad.AutoSubmitReport = false;
                        pad.Connect();
                    }
                    catch (VigemBusNotFoundException)
                    {
                        stream.Dispose();
                        client?.Dispose();
                        client = null;
                        pad = null;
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
                        stream.Dispose();
                        client?.Dispose();
                        client = null;
                        pad = null;
                        _emit(new
                        {
                            type = "error",
                            gameId,
                            message = $"Falha ao iniciar ViGEmBus: {ex.Message}"
                        });
                        return;
                    }
                }

                bool wasReconnect = everConnected;
                everConnected = true;
                waitingNotified = false;

                lock (_ds4StateGate)
                {
                    _lightbarDirty = true;
                }

                _emit(new
                {
                    type = "started",
                    gameId,
                    controller = name,
                    message = wasReconnect
                        ? $"Controle '{name}' reconectado — emulação Xbox 360 retomada"
                        : $"Emulando '{name}' como controle Xbox 360"
                });

                try
                {
                    using (stream)
                    {
                        stream.ReadTimeout = 250;
                        var buffer = new byte[device.GetMaxInputReportLength()];
                        (byte r, byte g, byte b)? lastRgb = null;
                        long lastPacketAt = Environment.TickCount64;
                        long lastHousekeepAt = lastPacketAt;

                        HandleDs4StateTelemetryAndHome(name, firstState);
                        TryApplyLightbar(stream, firstIsBt, firstState.BatteryPercent, firstState.IsCharging, ref lastRgb);
                        ApplyToXbox360(pad, firstState, GetConfigSnapshot());
                        pad.SubmitReport();

                        while (!token.IsCancellationRequested)
                        {
                            int read;
                            try
                            {
                                read = stream.Read(buffer, 0, buffer.Length);
                            }
                            catch (TimeoutException)
                            {
                                if (Environment.TickCount64 - lastPacketAt > 3500)
                                {
                                    _emit(new
                                    {
                                        type = "warning",
                                        gameId,
                                        message = $"Conexão perdida com '{name}'. Aguardando reconexão..."
                                    });
                                    waitingNotified = true;
                                    break;
                                }
                                continue;
                            }

                            if (read <= 0) continue;

                            if (!Ds4State.TryParse(buffer.AsSpan(0, read), out var state))
                                continue;

                            lastPacketAt = Environment.TickCount64;
                            if (lastPacketAt - lastHousekeepAt >= 1000)
                            {
                                lastHousekeepAt = lastPacketAt;
                                HandleDs4StateTelemetryAndHome(name, state);
                                TryApplyLightbar(stream, buffer[0] == 0x11, state.BatteryPercent, state.IsCharging, ref lastRgb);
                            }
                            else
                            {
                                _ds4Home.Update(state.Ps, type => _emit(new
                                {
                                    type,
                                    source = "ds4"
                                }));
                            }
                            // Emit nav events too; Go backend forwards them only when Pixelnite is the foreground window.
                            string? ds4ActiveDir = ResolveDs4Direction(state);
                            _ds4Nav.Update(
                                ds4ActiveDir,
                                state.Cross,
                                state.Circle,
                                state.Square,
                                state.Triangle,
                                state.Ps,
                                state.L1,
                                state.R1,
                                state.Options,
                                action => _emit(new
                                {
                                    type = "nav",
                                    action,
                                    source = "ds4"
                                }),
                                ResolveDs4RightScroll(state)
                            );
                            ApplyToXbox360(pad, state, GetConfigSnapshot());
                            pad.SubmitReport();
                        }
                    }
                }
                catch (OperationCanceledException)
                {
                    break;
                }
                catch
                {
                    // Controller disconnected (USB unplugged / BT sleep): reset report and wait for reconnect.
                    if (!waitingNotified)
                    {
                        waitingNotified = true;
                        _emit(new
                        {
                            type = "warning",
                            gameId,
                            message = $"Conexão perdida com '{name}'. Aguardando reconexão..."
                        });
                    }
                }

                if (pad is not null)
                {
                    try
                    {
                        pad.ResetReport();
                        pad.SubmitReport();
                    }
                    catch
                    {
                        // Ignore transient ViGEm reset errors
                    }
                }

                UpdateDs4Telemetry(null);
                _prevDs4PsPressed = false;
                _ds4Home.Reset();
                _ds4Nav.Reset();

                if (!token.IsCancellationRequested)
                {
                    token.WaitHandle.WaitOne(500);
                }
            }
        }
        catch (OperationCanceledException)
        {
            // Normal shutdown
        }
        finally
        {
            if (pad is not null)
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
            client?.Dispose();
        }
    }

    private void HandleDs4StateTelemetryAndHome(string name, Ds4State state)
    {
        _ds4Home.Update(state.Ps, type => _emit(new
        {
            type,
            source = "ds4"
        }));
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
        _ds4Home.Update(state.Ps, type => _emit(new
        {
            type,
            source = "ds4"
        }));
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

    private static string? ResolveDs4RightScroll(Ds4State s)
    {
        if (s.RightY < 64) return "scroll_up";
        if (s.RightY > 192) return "scroll_down";
        return null;
    }

    private void UpdateDs4Telemetry(ControllerTelemetry? telemetry)
    {
        lock (_ds4StateGate)
        {
            _latestDs4Telemetry = telemetry;
        }
    }

    private void TryApplyLightbar(
        HidStream stream,
        bool isBluetooth,
        int batteryPercent,
        bool isCharging,
        ref (byte r, byte g, byte b)? lastSent)
    {
        ControllerConfig cfg;
        bool dirty;
        lock (_ds4StateGate)
        {
            cfg = _config;
            dirty = _lightbarDirty;
        }

        var desired = ResolveLightbarRgb(cfg, batteryPercent, isCharging);
        if (!dirty && lastSent == desired)
            return;

        try
        {
            var report = Ds4State.BuildLightbarReport(isBluetooth, desired.r, desired.g, desired.b);
            stream.Write(report, 0, report.Length);
            lastSent = desired;
            lock (_ds4StateGate)
            {
                _lightbarDirty = false;
            }
        }
        catch
        {
            // Ignore transient HID output report errors (e.g., unsupported clone controller)
        }
    }

    private static (byte r, byte g, byte b) ResolveLightbarRgb(
        ControllerConfig cfg,
        int batteryPercent,
        bool isCharging)
    {
        string mode = (cfg.LightbarMode ?? "static").Trim().ToLowerInvariant();
        if (mode == "off")
            return (0, 0, 0);

        if (mode == "battery")
        {
            if (isCharging) return (59, 130, 246); // Blue while charging
            if (batteryPercent < 0) return (139, 92, 246); // Purple if unknown
            if (batteryPercent <= 20) return (239, 68, 68); // Red low
            if (batteryPercent <= 55) return (245, 158, 11); // Amber medium
            return (34, 197, 94); // Green full
        }

        string hex = (cfg.LightbarColor ?? "#3b82f6").Trim();
        if (hex.StartsWith('#') && hex.Length == 7 &&
            byte.TryParse(hex.AsSpan(1, 2), System.Globalization.NumberStyles.HexNumber, null, out byte r) &&
            byte.TryParse(hex.AsSpan(3, 2), System.Globalization.NumberStyles.HexNumber, null, out byte g) &&
            byte.TryParse(hex.AsSpan(5, 2), System.Globalization.NumberStyles.HexNumber, null, out byte b))
        {
            return (r, g, b);
        }

        return (59, 130, 246);
    }

    private static void ApplyToXbox360(IXbox360Controller pad, Ds4State s, ControllerConfig cfg)
    {
        pad.ResetReport();

        // Face buttons (PS -> Xbox, optional A<->B / X<->Y swap)
        if (cfg.SwapFaceButtons)
        {
            pad.SetButtonState(Xbox360Button.B, s.Cross);
            pad.SetButtonState(Xbox360Button.A, s.Circle);
            pad.SetButtonState(Xbox360Button.Y, s.Square);
            pad.SetButtonState(Xbox360Button.X, s.Triangle);
        }
        else
        {
            pad.SetButtonState(Xbox360Button.A, s.Cross);
            pad.SetButtonState(Xbox360Button.B, s.Circle);
            pad.SetButtonState(Xbox360Button.X, s.Square);
            pad.SetButtonState(Xbox360Button.Y, s.Triangle);
        }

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

        // Analog triggers with optional deadzone
        byte rawL2 = s.L2Trigger > 0 ? s.L2Trigger : (byte)(s.L2 ? 255 : 0);
        byte rawR2 = s.R2Trigger > 0 ? s.R2Trigger : (byte)(s.R2 ? 255 : 0);
        pad.SetSliderValue(Xbox360Slider.LeftTrigger, Ds4State.ApplyTriggerDeadzone(rawL2, cfg.TriggerDeadzone));
        pad.SetSliderValue(Xbox360Slider.RightTrigger, Ds4State.ApplyTriggerDeadzone(rawR2, cfg.TriggerDeadzone));

        // Analog sticks with radial anti-drift deadzone (Xbox Y axis is inverted relative to HID)
        var (lx, ly) = Ds4State.ApplyStickDeadzone(s.LeftX, s.LeftY, cfg.LeftStickDeadzone, invertY: !cfg.InvertLeftY);
        var (rx, ry) = Ds4State.ApplyStickDeadzone(s.RightX, s.RightY, cfg.RightStickDeadzone, invertY: !cfg.InvertRightY);
        pad.SetAxisValue(Xbox360Axis.LeftThumbX, lx);
        pad.SetAxisValue(Xbox360Axis.LeftThumbY, ly);
        pad.SetAxisValue(Xbox360Axis.RightThumbX, rx);
        pad.SetAxisValue(Xbox360Axis.RightThumbY, ry);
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
