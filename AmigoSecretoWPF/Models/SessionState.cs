namespace AmigoSecretoWPF.Models;

public sealed class SessionState
{
    public List<string> Participants { get; set; } = new();
    public Dictionary<string, string> Assignments { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public List<string> CompletedParticipants { get; set; } = new();
    public string AdminSalt { get; set; } = string.Empty;
    public string AdminPasswordHash { get; set; } = string.Empty;
    public bool IsLocked { get; set; }
}
