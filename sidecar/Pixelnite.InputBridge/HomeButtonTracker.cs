namespace Pixelnite.InputBridge;

public sealed class HomeButtonTracker
{
    public const long HoldThresholdMs = 650;

    private bool _pressed;
    private long _pressedAt;
    private bool _holdFired;

    public void Update(bool isPressed, Action<string> onEvent)
    {
        long now = Environment.TickCount64;

        if (isPressed)
        {
            if (!_pressed)
            {
                _pressed = true;
                _pressedAt = now;
                _holdFired = false;
            }
            else if (!_holdFired && now - _pressedAt >= HoldThresholdMs)
            {
                _holdFired = true;
                onEvent("home_hold");
            }
        }
        else if (_pressed)
        {
            _pressed = false;
            if (!_holdFired)
            {
                onEvent("home_tap");
            }
            _holdFired = false;
        }
    }

    public void Reset()
    {
        _pressed = false;
        _pressedAt = 0;
        _holdFired = false;
    }
}
