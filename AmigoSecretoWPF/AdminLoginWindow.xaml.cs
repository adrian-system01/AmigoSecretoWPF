using System.Windows;
using System.Windows.Input;

namespace AmigoSecretoWPF;

public partial class AdminLoginWindow : Window
{
    public string Password => PasswordInput.Password;

    public AdminLoginWindow()
    {
        InitializeComponent();
        Loaded += (_, _) => PasswordInput.Focus();
    }

    private void Unlock_Click(object sender, RoutedEventArgs e)
    {
        if (string.IsNullOrEmpty(PasswordInput.Password))
            return;
        DialogResult = true;
    }

    private void PasswordInput_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter)
        {
            e.Handled = true;
            Unlock_Click(this, new RoutedEventArgs());
        }
    }
}
