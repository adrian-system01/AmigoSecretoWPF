using System.Windows;

namespace AmigoSecretoWPF;

public partial class AdminSetupWindow : Window
{
    public string Password { get; private set; } = string.Empty;

    public AdminSetupWindow(bool isPasswordChange = false)
    {
        InitializeComponent();
        if (isPasswordChange)
        {
            Title = "Cambiar contraseña de administrador";
            TitleText.Text = "Actualiza tu contraseña";
            DescriptionText.Text = "La nueva contraseña se guardará protegida y no se mostrará a los participantes.";
            SaveButton.Content = "CAMBIAR CONTRASEÑA";
        }

        Loaded += (_, _) => PasswordInput.Focus();
    }

    private void Save_Click(object sender, RoutedEventArgs e)
    {
        string password = PasswordInput.Password;
        if (password.Length < 8)
        {
            ErrorText.Text = "Usa al menos 8 caracteres para proteger los resultados.";
            return;
        }

        if (!string.Equals(password, ConfirmInput.Password, StringComparison.Ordinal))
        {
            ErrorText.Text = "Las contraseñas no coinciden.";
            ConfirmInput.Clear();
            ConfirmInput.Focus();
            return;
        }

        Password = password;
        DialogResult = true;
    }
}
