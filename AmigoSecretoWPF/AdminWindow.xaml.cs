using System.Collections.ObjectModel;
using System.Windows;
using AmigoSecretoWPF.Models;
using AmigoSecretoWPF.Services;

namespace AmigoSecretoWPF;

public sealed class AssignmentRow
{
    public int Number { get; set; }
    public string Participant { get; set; } = string.Empty;
    public string AssignedTo { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public bool IsCompleted { get; set; }
}

public partial class AdminWindow : Window
{
    private readonly ObservableCollection<AssignmentRow> _rows = new();
    private readonly SessionState _session;
    private readonly SessionStore _store = new();
    public bool WasNewDraw { get; private set; }
    public string? ReenabledParticipant { get; private set; }

    public AdminWindow(SessionState session)
    {
        InitializeComponent();
        _session = session;

        int index = 1;
        foreach (string participant in session.Participants)
        {
            bool completed = session.CompletedParticipants.Contains(participant, StringComparer.OrdinalIgnoreCase);
            _rows.Add(new AssignmentRow
            {
                Number = index++,
                Participant = participant,
                AssignedTo = session.Assignments.TryGetValue(participant, out string? assigned) ? assigned : "Sin asignación",
                Status = completed ? "COMPLETADO" : "PENDIENTE",
                IsCompleted = completed
            });
        }

        AssignmentsGrid.ItemsSource = _rows;
        CompletedCount.Text = $"{session.CompletedParticipants.Count} / {session.Participants.Count} completados";
        SessionStatus.Text = session.IsLocked ? "SESIÓN CERRADA" : "SESIÓN ACTIVA";
    }

    private void ChangePassword_Click(object sender, RoutedEventArgs e)
    {
        var setup = new AdminSetupWindow(isPasswordChange: true) { Owner = this };
        if (setup.ShowDialog() != true)
            return;

        string previousSalt = _session.AdminSalt;
        string previousHash = _session.AdminPasswordHash;
        try
        {
            SessionStore.SetAdminPassword(_session, setup.Password);
            _store.Save(_session);
            MessageBox.Show("La contraseña se actualizó y quedó protegida en este equipo.",
                "Administrador", MessageBoxButton.OK, MessageBoxImage.Information);
        }
        catch (Exception ex)
        {
            _session.AdminSalt = previousSalt;
            _session.AdminPasswordHash = previousHash;
            MessageBox.Show("No se pudo actualizar la contraseña.\n\n" + ex.Message,
                "Error al cambiar contraseña", MessageBoxButton.OK, MessageBoxImage.Error);
        }
    }

    private void Reset_Click(object sender, RoutedEventArgs e)
    {
        MessageBoxResult confirmation = MessageBox.Show(
            "Se borrará el progreso de participación y se desbloqueará la ruleta. Las asignaciones actuales no cambiarán. ¿Continuar?",
            "Reiniciar ruleta", MessageBoxButton.YesNo, MessageBoxImage.Question);
        if (confirmation != MessageBoxResult.Yes)
            return;

        try
        {
            _store.ResetRoulette(_session);
            UpdateProgress();
            MessageBox.Show("La ruleta se reinició. Las asignaciones permanecen iguales.",
                "Administrador", MessageBoxButton.OK, MessageBoxImage.Information);
            DialogResult = true;
        }
        catch (Exception ex)
        {
            MessageBox.Show("No se pudo reiniciar la ruleta. El progreso anterior se conserva.\n\n" + ex.Message,
                "Error al reiniciar", MessageBoxButton.OK, MessageBoxImage.Error);
        }
    }

    private void NewDraw_Click(object sender, RoutedEventArgs e)
    {
        MessageBoxResult confirmation = MessageBox.Show(
            "Se crearán parejas nuevas, distintas a todas las del sorteo anterior, y se borrará el progreso de participación. La nueva lista quedará disponible en el panel administrador. ¿Continuar?",
            "Iniciar nuevo sorteo", MessageBoxButton.YesNo, MessageBoxImage.Question);
        if (confirmation != MessageBoxResult.Yes)
            return;

        try
        {
            _store.StartNewDraw(_session);
            foreach (AssignmentRow row in _rows)
            {
                if (_session.Assignments.TryGetValue(row.Participant, out string? assigned))
                    row.AssignedTo = assigned;
            }
            UpdateProgress();
            AssignmentsGrid.Items.Refresh();
            WasNewDraw = true;
            MessageBox.Show("Se generó un nuevo sorteo con parejas diferentes.",
                "Nuevo sorteo", MessageBoxButton.OK, MessageBoxImage.Information);
            DialogResult = true;
        }
        catch (Exception ex)
        {
            MessageBox.Show("No se pudo crear el nuevo sorteo. El sorteo anterior se conserva.\n\n" + ex.Message,
                "Error al crear el sorteo", MessageBoxButton.OK, MessageBoxImage.Error);
        }
    }

    private void Copy_Click(object sender, RoutedEventArgs e)
    {
        string content = "PARTICIPANTE\tAMIGO SECRETO\tESTADO" + Environment.NewLine +
                         string.Join(Environment.NewLine, _rows.Select(row =>
                             $"{row.Participant}\t{row.AssignedTo}\t{row.Status}"));
        Clipboard.SetText(content);
        MessageBox.Show("La lista se copió al portapapeles.", "Administrador", MessageBoxButton.OK, MessageBoxImage.Information);
    }

    private void ResetParticipant_Click(object sender, RoutedEventArgs e)
    {
        if (sender is not System.Windows.Controls.Button { Tag: string participant })
            return;

        MessageBoxResult confirmation = MessageBox.Show(
            $"Se permitirá que {participant} vuelva a ingresar y vea la misma asignación. ¿Continuar?",
            "Permitir reingreso", MessageBoxButton.YesNo, MessageBoxImage.Question);
        if (confirmation != MessageBoxResult.Yes)
            return;

        try
        {
            if (!_store.ResetParticipant(_session, participant))
                return;

            UpdateProgress();
            ReenabledParticipant = participant;
            MessageBox.Show($"{participant} puede volver a ingresar. Su asignación no cambió.",
                "Reingreso permitido", MessageBoxButton.OK, MessageBoxImage.Information);
            DialogResult = true;
        }
        catch (Exception ex)
        {
            MessageBox.Show($"No se pudo permitir el reingreso de {participant}. El estado anterior se conserva.\n\n{ex.Message}",
                "Error al permitir reingreso", MessageBoxButton.OK, MessageBoxImage.Error);
        }
    }

    private void UpdateProgress()
    {
        foreach (AssignmentRow row in _rows)
        {
            row.IsCompleted = _session.CompletedParticipants.Contains(row.Participant, StringComparer.OrdinalIgnoreCase);
            row.Status = row.IsCompleted ? "COMPLETADO" : "PENDIENTE";
        }
        AssignmentsGrid.Items.Refresh();
        CompletedCount.Text = $"{_session.CompletedParticipants.Count} / {_session.Participants.Count} completados";
        SessionStatus.Text = _session.IsLocked ? "SESIÓN CERRADA" : "SESIÓN ACTIVA";
    }

    private void Close_Click(object sender, RoutedEventArgs e) => Close();
}
