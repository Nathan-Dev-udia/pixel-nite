using System.Text.Json;
using Pixelnite.InputBridge;

static void Emit(object payload)
{
    Console.Out.WriteLine(JsonSerializer.Serialize(payload));
    Console.Out.Flush();
}

using var bridge = new BridgeService(Emit);

if (args.Contains("--probe"))
{
    var found = bridge.FindDs4Devices()
        .Select(d => new
        {
            name = BridgeService.SafeName(d),
            vid = $"0x{d.VendorID:X4}",
            pid = $"0x{d.ProductID:X4}",
            maxInputLength = d.GetMaxInputReportLength(),
        })
        .ToList();

    Emit(new { type = "probe", count = found.Count, devices = found });
    return;
}

bridge.StartMonitor();
Emit(new { type = "ready", message = "Pixelnite.InputBridge pronto" });

string? line;
while ((line = Console.In.ReadLine()) is not null)
{
    if (string.IsNullOrWhiteSpace(line)) continue;

    try
    {
        using var doc = JsonDocument.Parse(line);
        var root = doc.RootElement;
        string action = root.TryGetProperty("action", out var a) ? (a.GetString() ?? "") : "";
        string gameId = root.TryGetProperty("gameId", out var g) ? (g.GetString() ?? "") : "";

        switch (action.ToLowerInvariant())
        {
            case "start":
                bridge.Start(gameId);
                break;
            case "stop":
                bridge.Stop();
                break;
            case "media_mode":
                bool enabled = root.TryGetProperty("enabled", out var en) && en.ValueKind == JsonValueKind.True;
                bridge.SetMediaMode(enabled);
                break;
            case "config":
                if (root.TryGetProperty("config", out var cfgEl))
                {
                    var cfg = JsonSerializer.Deserialize<ControllerConfig>(
                        cfgEl.GetRawText(),
                        new JsonSerializerOptions { PropertyNameCaseInsensitive = true }
                    );
                    if (cfg is not null)
                    {
                        bridge.UpdateConfig(cfg);
                    }
                }
                break;
            case "probe":
                var devices = bridge.FindDs4Devices()
                    .Select(d => new
                    {
                        name = BridgeService.SafeName(d),
                        vid = $"0x{d.VendorID:X4}",
                        pid = $"0x{d.ProductID:X4}",
                    })
                    .ToList();
                Emit(new { type = "probe", count = devices.Count, devices });
                break;
            default:
                Emit(new { type = "error", message = $"Ação desconhecida: {action}" });
                break;
        }
    }
    catch (Exception ex)
    {
        Emit(new { type = "error", message = ex.Message });
    }
}

bridge.Stop();
Environment.Exit(0);
