using System.IO;
using System.Security.Cryptography;
using System.Text.Json;
using AmigoSecretoWPF.Models;

namespace AmigoSecretoWPF.Services;

public sealed class SessionStore
{
    private static readonly IReadOnlyDictionary<string, string> ProvidedAssignments =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["ELMER"] = "ANGELINE",
            ["JUNIOR"] = "CINTHYA",
            ["YENIFER"] = "JUNIOR",
            ["ELISANDRO"] = "YENIFER",
            ["ADRIAN"] = "BIANCA",
            ["ANTHONY"] = "NICSA",
            ["ANGELINE"] = "ROCIO",
            ["CINTHYA"] = "ANTHONY",
            ["BIANCA"] = "ANIEL",
            ["ROCIO"] = "ANDERSON",
            ["FABIANA"] = "JESUS",
            ["ANIEL"] = "ADRIAN",
            ["NICSA"] = "ANGEL",
            ["ANGEL"] = "LYAM",
            ["JESUS"] = "ELMER",
            ["YANINA"] = "NICOLAS",
            ["DYLAN"] = "LILIANA",
            ["NICOLAS"] = "FABIANA",
            ["LILIANA"] = "ELISANDRO",
            ["ANDERSON"] = "YANINA",
            ["LYAM"] = "DYLAN"
        };

    private static readonly IReadOnlyDictionary<string, string> ParticipantNameCorrections =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["JUNIO"] = "JUNIOR",
            ["ENGELINE"] = "ANGELINE",
            ["JESÚS"] = "JESUS",
            ["YOVANA"] = "CINTHYA",
            ["VIANCA"] = "BIANCA"
        };

    private readonly string _folder = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "AmigoSecretoWPF");
    private string FilePath => Path.Combine(_folder, "session.dat");

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNameCaseInsensitive = true
    };

    public SessionState LoadOrCreate(IReadOnlyList<string> participants)
    {
        ValidateParticipants(participants);
        Directory.CreateDirectory(_folder);

        if (File.Exists(FilePath))
        {
            byte[] protectedBytes = File.ReadAllBytes(FilePath);
            byte[] jsonBytes = DpapiProtector.Unprotect(protectedBytes);
            var loaded = JsonSerializer.Deserialize<SessionState>(jsonBytes, JsonOptions)
                         ?? throw new InvalidDataException("El archivo de sesión está vacío o dañado.");
            if (loaded.Participants is null || loaded.Assignments is null)
                throw new InvalidDataException("La sesión guardada no contiene una lista de participantes o asignaciones válida.");

            ValidateParticipants(loaded.Participants);
            loaded.CompletedParticipants ??= new List<string>();

            bool needsSave = false;
            if (!loaded.Participants.SequenceEqual(participants, StringComparer.OrdinalIgnoreCase))
            {
                if (!TryMigrateParticipantNames(loaded, participants))
                    throw new InvalidDataException("La lista de participantes no coincide con la sesión guardada. No se modificó el sorteo.");
                needsSave = true;
            }

            loaded.Assignments = new Dictionary<string, string>(loaded.Assignments, StringComparer.OrdinalIgnoreCase);
            if (loaded.CompletedParticipants.Count == 0)
            {
                Dictionary<string, string> providedAssignments = CreateProvidedAssignments(participants);
                if (!AssignmentsMatch(loaded.Assignments, providedAssignments))
                {
                    loaded.Assignments = providedAssignments;
                    needsSave = true;
                }
            }
            else if (!AssignmentsAreValid(loaded.Participants, loaded.Assignments))
            {
                throw new InvalidDataException("Las asignaciones guardadas no son válidas. No se modificó el sorteo.");
            }

            var participantSet = new HashSet<string>(loaded.Participants, StringComparer.OrdinalIgnoreCase);
            if (loaded.CompletedParticipants.Any(name => !participantSet.Contains(name)) ||
                loaded.CompletedParticipants.Distinct(StringComparer.OrdinalIgnoreCase).Count() != loaded.CompletedParticipants.Count)
            {
                throw new InvalidDataException("La lista de participaciones completadas está dañada. No se modificó el sorteo.");
            }

            bool shouldBeLocked = loaded.CompletedParticipants.Count >= loaded.Participants.Count;
            if (loaded.IsLocked != shouldBeLocked)
            {
                loaded.IsLocked = shouldBeLocked;
                needsSave = true;
            }

            if (needsSave)
                Save(loaded);
            return loaded;
        }

        var state = new SessionState
        {
            Participants = participants.ToList(),
            Assignments = CreateProvidedAssignments(participants),
            CompletedParticipants = new List<string>()
        };
        Save(state);
        return state;
    }

    public void Save(SessionState state)
    {
        Directory.CreateDirectory(_folder);
        state.IsLocked = state.CompletedParticipants.Count >= state.Participants.Count;
        string temporaryPath = FilePath + ".tmp";
        byte[] jsonBytes = JsonSerializer.SerializeToUtf8Bytes(state, JsonOptions);
        byte[] protectedBytes = DpapiProtector.Protect(jsonBytes);
        File.WriteAllBytes(temporaryPath, protectedBytes);

        File.Move(temporaryPath, FilePath, true);
    }

    public void ResetRoulette(SessionState state)
    {
        List<string> completedParticipants = state.CompletedParticipants.ToList();
        bool wasLocked = state.IsLocked;

        state.CompletedParticipants.Clear();
        state.IsLocked = false;

        try
        {
            Save(state);
        }
        catch
        {
            state.CompletedParticipants = completedParticipants;
            state.IsLocked = wasLocked;
            throw;
        }
    }

    public bool ResetParticipant(SessionState state, string participant)
    {
        if (!state.Participants.Contains(participant, StringComparer.OrdinalIgnoreCase))
            throw new ArgumentException("El participante no pertenece a esta sesión.", nameof(participant));

        List<string> completedParticipants = state.CompletedParticipants.ToList();
        bool wasLocked = state.IsLocked;
        int removed = state.CompletedParticipants.RemoveAll(name =>
            string.Equals(name, participant, StringComparison.OrdinalIgnoreCase));
        if (removed == 0)
            return false;

        try
        {
            Save(state);
            return true;
        }
        catch
        {
            state.CompletedParticipants = completedParticipants;
            state.IsLocked = wasLocked;
            throw;
        }
    }

    public void StartNewDraw(SessionState state)
    {
        Dictionary<string, string> previousAssignments = new(state.Assignments, StringComparer.OrdinalIgnoreCase);
        Dictionary<string, string> newAssignments = CreateAssignments(state.Participants, previousAssignments);
        List<string> completedParticipants = state.CompletedParticipants.ToList();
        bool wasLocked = state.IsLocked;

        state.Assignments = newAssignments;
        state.CompletedParticipants.Clear();
        state.IsLocked = false;

        try
        {
            Save(state);
        }
        catch
        {
            state.Assignments = previousAssignments;
            state.CompletedParticipants = completedParticipants;
            state.IsLocked = wasLocked;
            throw;
        }
    }

    public static void SetAdminPassword(SessionState state, string password)
    {
        byte[] salt = RandomNumberGenerator.GetBytes(16);
        byte[] hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, 240_000, HashAlgorithmName.SHA256, 32);
        state.AdminSalt = Convert.ToBase64String(salt);
        state.AdminPasswordHash = Convert.ToBase64String(hash);
    }

    public static bool VerifyAdminPassword(SessionState state, string password)
    {
        if (string.IsNullOrWhiteSpace(state.AdminSalt) || string.IsNullOrWhiteSpace(state.AdminPasswordHash))
            return false;

        try
        {
            byte[] salt = Convert.FromBase64String(state.AdminSalt);
            byte[] expected = Convert.FromBase64String(state.AdminPasswordHash);
            byte[] actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, 240_000, HashAlgorithmName.SHA256, expected.Length);
            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static Dictionary<string, string> CreateAssignments(
        IReadOnlyList<string> names,
        IReadOnlyDictionary<string, string>? previousAssignments = null)
    {
        ValidateParticipants(names);

        if (names.Count < 2)
            throw new InvalidOperationException("Se necesitan al menos dos participantes.");

        if (previousAssignments is not null && names.Count < 3)
            throw new InvalidOperationException("Se necesitan al menos tres participantes para cambiar todas las parejas sin autoasignaciones.");

        string[] recipients = names.ToArray();
        for (int attempt = 0; attempt < 10_000; attempt++)
        {
            for (int i = recipients.Length - 1; i > 0; i--)
            {
                int swapIndex = RandomNumberGenerator.GetInt32(i + 1);
                (recipients[i], recipients[swapIndex]) = (recipients[swapIndex], recipients[i]);
            }

            bool isValid = true;
            for (int i = 0; i < names.Count; i++)
            {
                if (string.Equals(names[i], recipients[i], StringComparison.OrdinalIgnoreCase) ||
                    (previousAssignments is not null &&
                     previousAssignments.TryGetValue(names[i], out string? previousRecipient) &&
                     string.Equals(previousRecipient, recipients[i], StringComparison.OrdinalIgnoreCase)))
                {
                    isValid = false;
                    break;
                }
            }

            if (!isValid)
                continue;

            var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < names.Count; i++)
                result[names[i]] = recipients[i];
            return result;
        }

        throw new InvalidOperationException("No se pudo generar una nueva combinación válida. No se modificó el sorteo.");
    }

    private static Dictionary<string, string> CreateProvidedAssignments(IReadOnlyList<string> names)
    {
        ValidateParticipants(names);
        if (names.Count != ProvidedAssignments.Count ||
            names.Any(name => !ProvidedAssignments.ContainsKey(name)) ||
            names.Any(name => string.Equals(name, ProvidedAssignments[name], StringComparison.OrdinalIgnoreCase)) ||
            ProvidedAssignments.Values.Distinct(StringComparer.OrdinalIgnoreCase).Count() != names.Count ||
            ProvidedAssignments.Values.Any(recipient => !names.Contains(recipient, StringComparer.OrdinalIgnoreCase)))
        {
            throw new InvalidDataException("Las asignaciones configuradas no coinciden con la lista de participantes.");
        }

        return names.ToDictionary(
            name => name,
            name => ProvidedAssignments[name],
            StringComparer.OrdinalIgnoreCase);
    }

    private static bool AssignmentsAreValid(
        IReadOnlyList<string> participants,
        IReadOnlyDictionary<string, string> assignments)
    {
        if (assignments.Count != participants.Count)
            return false;

        var recipients = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (string participant in participants)
        {
            if (!assignments.TryGetValue(participant, out string? recipient) ||
                string.IsNullOrWhiteSpace(recipient) ||
                !participants.Contains(recipient, StringComparer.OrdinalIgnoreCase) ||
                string.Equals(participant, recipient, StringComparison.OrdinalIgnoreCase) ||
                !recipients.Add(recipient))
            {
                return false;
            }
        }

        return true;
    }

    private static bool AssignmentsMatch(
        IReadOnlyDictionary<string, string> current,
        IReadOnlyDictionary<string, string> expected) =>
        current.Count == expected.Count &&
        expected.All(pair =>
            current.TryGetValue(pair.Key, out string? recipient) &&
            string.Equals(recipient, pair.Value, StringComparison.OrdinalIgnoreCase));

    private static void ValidateParticipants(IReadOnlyList<string> names)
    {
        var uniqueNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (string? name in names)
        {
            if (string.IsNullOrWhiteSpace(name) || !uniqueNames.Add(name.Trim()))
                throw new InvalidDataException("La lista de participantes contiene nombres vacíos o repetidos.");
        }
    }

    private static bool TryMigrateParticipantNames(SessionState state, IReadOnlyList<string> currentParticipants)
    {
        List<string> correctedParticipants = state.Participants
            .Select(CorrectParticipantName)
            .ToList();
        if (!correctedParticipants.SequenceEqual(currentParticipants, StringComparer.OrdinalIgnoreCase))
            return false;

        var renamedAssignments = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach ((string participant, string assignedTo) in state.Assignments)
        {
            string renamedParticipant = CorrectParticipantName(participant);
            string renamedRecipient = CorrectParticipantName(assignedTo);
            if (!renamedAssignments.TryAdd(renamedParticipant, renamedRecipient))
                throw new InvalidDataException("No se pudo corregir el nombre en las asignaciones guardadas porque hay participantes repetidos.");
        }

        state.Participants = currentParticipants.ToList();
        state.Assignments = renamedAssignments;
        state.CompletedParticipants = state.CompletedParticipants
            .Select(CorrectParticipantName)
            .ToList();
        return true;
    }

    private static string CorrectParticipantName(string name) =>
        ParticipantNameCorrections.TryGetValue(name, out string? correctedName) ? correctedName : name;
}
