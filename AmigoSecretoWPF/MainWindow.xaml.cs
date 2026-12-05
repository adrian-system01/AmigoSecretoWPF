using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Shapes;
using System.Windows.Threading;
using System.Media;
using System.Globalization;
using AmigoSecretoWPF.Models;
using AmigoSecretoWPF.Services;

namespace AmigoSecretoWPF;

public partial class MainWindow : Window
{
    private static readonly string[] ParticipantNames =
    {
        "LILIANA", "ELMER", "JUNIOR", "YENIFER", "ELISANDRO", "ADRIAN",
        "ANTHONY", "ANGELINE", "CINTHYA", "BIANCA", "ROCIO", "FABIANA",
        "ANIEL", "NICSA", "ANGEL", "JESUS", "YANINA", "DYLAN", "NICOLAS",
        "ANDERSON", "LYAM"
    };
    private static readonly IReadOnlyDictionary<string, string> ParticipantAliases =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["YOVANA"] = "CINTHYA",
            ["VIANCA"] = "BIANCA"
        };

    private readonly SessionStore _store = new();
    private readonly SoundPlayer _wheelSound = new(
        System.IO.Path.Combine(AppContext.BaseDirectory, "Assets", "wheel-spin.wav"));
    private readonly SoundPlayer _resultSound = new(
        System.IO.Path.Combine(AppContext.BaseDirectory, "Assets", "result-chime.wav"));
    private readonly MediaPlayer _backgroundMusic = new();
    private readonly MediaPlayer _underwaterMusic = new();
    private SessionState? _session;
    private string? _currentParticipant;
    private bool _isSpinning;
    private bool _backgroundMusicOpened;
    private bool _underwaterMusicOpened;
    private bool _musicStarted;
    private bool _musicIsDucked;
    private bool _musicErrorShown;
    private DispatcherTimer? _musicFadeTimer;
    private DateTime _musicFadeStarted;
    private double _normalMusicStartVolume;
    private double _underwaterMusicStartVolume;
    private double _normalMusicTargetVolume;
    private double _underwaterMusicTargetVolume;

    public MainWindow()
    {
        InitializeComponent();
        _wheelSound.Load();
        _resultSound.Load();
        _backgroundMusic.MediaOpened += (_, _) =>
        {
            _backgroundMusicOpened = true;
            TryStartBackgroundMusic();
        };
        _underwaterMusic.MediaOpened += (_, _) =>
        {
            _underwaterMusicOpened = true;
            TryStartBackgroundMusic();
        };
        _backgroundMusic.MediaEnded += (_, _) =>
        {
            _backgroundMusic.Position = TimeSpan.Zero;
            _backgroundMusic.Play();
        };
        _underwaterMusic.MediaEnded += (_, _) =>
        {
            _underwaterMusic.Position = TimeSpan.Zero;
            _underwaterMusic.Play();
        };
        _backgroundMusic.MediaFailed += (_, e) => ShowBackgroundMusicFailure(e.ErrorException);
        _underwaterMusic.MediaFailed += (_, e) => ShowBackgroundMusicFailure(e.ErrorException);
        Closed += (_, _) =>
        {
            _musicFadeTimer?.Stop();
            _wheelSound.Stop();
            _resultSound.Stop();
            _wheelSound.Dispose();
            _resultSound.Dispose();
            _backgroundMusic.Stop();
            _underwaterMusic.Stop();
            _backgroundMusic.Close();
            _underwaterMusic.Close();
        };
    }

    private void Window_Loaded(object sender, RoutedEventArgs e)
    {
        StartSnowfall();
        StartBackgroundMusic();
        UpdateResponsiveLayout();

        try
        {
            _session = _store.LoadOrCreate(ParticipantNames);

            if (string.IsNullOrWhiteSpace(_session.AdminPasswordHash))
            {
                var setup = new AdminSetupWindow { Owner = this };
                if (setup.ShowDialog() != true)
                {
                    MessageBox.Show("Debes configurar la contraseña de administrador para proteger los resultados.",
                        "Configuración requerida", MessageBoxButton.OK, MessageBoxImage.Information);
                    Close();
                    return;
                }

                SessionStore.SetAdminPassword(_session, setup.Password);
                _store.Save(_session);
            }

            if (_session.IsLocked)
                ShowFinishedPanel();
            else
                NameBox.Focus();
        }
        catch (Exception ex)
        {
            MessageBox.Show("No se pudo cargar la sesión. No se ha iniciado un sorteo nuevo.\n\n" + ex.Message,
                "Error de sesión", MessageBoxButton.OK, MessageBoxImage.Error);
            Close();
        }
    }

    private void Window_SizeChanged(object sender, SizeChangedEventArgs e)
    {
        UpdateResponsiveLayout();
    }

    private void UpdateResponsiveLayout()
    {
        bool isCompact = ActualWidth < 700 || ActualHeight < 720;

        ContentGrid.Margin = isCompact
            ? new Thickness(18, 14, 18, 14)
            : new Thickness(48, 28, 48, 28);

        EntryPanel.Width = isCompact
            ? Math.Max(280, ActualWidth - 36)
            : 560;
        EntryTitleText.FontSize = isCompact ? 31 : 46;
        EntrySubtitleText.FontSize = isCompact ? 31 : 46;

        RevealCard.Width = isCompact
            ? Math.Max(280, ActualWidth - 32)
            : 480;
        RevealCard.Padding = isCompact
            ? new Thickness(22, 24, 22, 24)
            : new Thickness(38, 35, 38, 35);
        ResultName.FontSize = isCompact ? 28 : 38;

        if (isCompact)
        {
            DrawPanel.ColumnDefinitions.Clear();
            DrawPanel.RowDefinitions[0].Height = GridLength.Auto;
            DrawPanel.RowDefinitions[1].Height = new GridLength(1, GridUnitType.Star);

            SpinControlsPanel.SetValue(Grid.ColumnProperty, 0);
            SpinControlsPanel.SetValue(Grid.RowProperty, 0);
            SpinControlsPanel.Margin = new Thickness(0, 0, 0, 8);
            SpinControlsPanel.HorizontalAlignment = HorizontalAlignment.Center;
            SpinControlsPanel.Width = Math.Max(280, ActualWidth - 36);
            WelcomeText.FontSize = 28;
            SpinButton.MinWidth = 220;

            WheelPanel.SetValue(Grid.ColumnProperty, 0);
            WheelPanel.SetValue(Grid.RowProperty, 1);
            WheelPanel.Width = 360;
            WheelPanel.Height = 390;
            WheelShell.Width = 320;
            WheelShell.Height = 320;
            WheelShell.CornerRadius = new CornerRadius(160);
            WheelFace.LayoutTransform = new ScaleTransform(0.76, 0.76);
        }
        else
        {
            if (DrawPanel.ColumnDefinitions.Count == 0)
            {
                DrawPanel.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1.05, GridUnitType.Star) });
                DrawPanel.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(0.95, GridUnitType.Star) });
            }

            SpinControlsPanel.SetValue(Grid.ColumnProperty, 0);
            SpinControlsPanel.SetValue(Grid.RowProperty, 0);
            SpinControlsPanel.Margin = new Thickness(10, 0, 0, 0);
            SpinControlsPanel.HorizontalAlignment = HorizontalAlignment.Left;
            SpinControlsPanel.Width = double.NaN;
            WelcomeText.FontSize = 38;
            SpinButton.MinWidth = 230;

            WheelPanel.SetValue(Grid.ColumnProperty, 1);
            WheelPanel.SetValue(Grid.RowProperty, 0);
            WheelPanel.Width = 480;
            WheelPanel.Height = 510;
            WheelShell.Width = 438;
            WheelShell.Height = 438;
            WheelShell.CornerRadius = new CornerRadius(219);
            WheelFace.LayoutTransform = null;
        }
    }

    private void StartBackgroundMusic()
    {
        string assetsFolder = System.IO.Path.Combine(AppContext.BaseDirectory, "Assets");
        _backgroundMusic.Open(new Uri(System.IO.Path.Combine(assetsFolder, "holiday-music.wav"), UriKind.Absolute));
        _underwaterMusic.Open(new Uri(System.IO.Path.Combine(assetsFolder, "holiday-music-underwater.wav"), UriKind.Absolute));
    }

    private void TryStartBackgroundMusic()
    {
        if (_musicStarted || !_backgroundMusicOpened || !_underwaterMusicOpened)
            return;

        _musicStarted = true;
        _backgroundMusic.Volume = _musicIsDucked ? 0 : 0.24;
        _underwaterMusic.Volume = _musicIsDucked ? 0.09 : 0;
        _backgroundMusic.Play();
        _underwaterMusic.Play();
    }

    private void SetMusicUnderwater(bool isUnderwater)
    {
        _musicIsDucked = isUnderwater;
        if (!_musicStarted)
            return;

        AnimateMusicVolume(isUnderwater);
    }

    private void ResetDrawLayout()
    {
        SpinControlsPanel.BeginAnimation(UIElement.OpacityProperty, null);
        SpinControlsPanel.Opacity = 1;
        SpinControlsTranslate.BeginAnimation(TranslateTransform.XProperty, null);
        SpinControlsTranslate.X = 0;
        WheelCenterTransform.BeginAnimation(TranslateTransform.XProperty, null);
        WheelCenterTransform.X = 0;
        SpinBackdrop.BeginAnimation(UIElement.OpacityProperty, null);
        SpinBackdrop.Opacity = 0;
    }

    private async Task FocusWheelForSpinAsync()
    {
        Point wheelCenter = WheelPanel.TransformToAncestor(DrawPanel).Transform(
            new Point(WheelPanel.ActualWidth / 2, WheelPanel.ActualHeight / 2));
        double targetX = (DrawPanel.ActualWidth / 2) - wheelCenter.X;

        var controlsFade = new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(420))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseIn }
        };
        SpinControlsPanel.BeginAnimation(UIElement.OpacityProperty, controlsFade);
        SpinControlsTranslate.BeginAnimation(
            TranslateTransform.XProperty,
            new DoubleAnimation(0, -34, TimeSpan.FromMilliseconds(420))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseIn }
            });

        var centerAnimation = new DoubleAnimation(0, targetX, TimeSpan.FromMilliseconds(650))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
        };
        WheelCenterTransform.BeginAnimation(TranslateTransform.XProperty, centerAnimation);
        SpinBackdrop.BeginAnimation(
            UIElement.OpacityProperty,
            new DoubleAnimation(0, 0.32, TimeSpan.FromMilliseconds(500))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
            });

        await Task.Delay(650);
    }

    private void AnimateMusicVolume(bool isUnderwater)
    {
        _musicFadeTimer?.Stop();
        _normalMusicStartVolume = _backgroundMusic.Volume;
        _underwaterMusicStartVolume = _underwaterMusic.Volume;
        _normalMusicTargetVolume = isUnderwater ? 0 : 0.24;
        _underwaterMusicTargetVolume = isUnderwater ? 0.09 : 0;
        _musicFadeStarted = DateTime.UtcNow;
        _musicFadeTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(16) };
        _musicFadeTimer.Tick += MusicFadeTimer_Tick;
        _musicFadeTimer.Start();
    }

    private void MusicFadeTimer_Tick(object? sender, EventArgs e)
    {
        double progress = Math.Clamp((DateTime.UtcNow - _musicFadeStarted).TotalMilliseconds / 350, 0, 1);
        double eased = progress * progress * (3 - 2 * progress);
        _backgroundMusic.Volume = _normalMusicStartVolume +
            (_normalMusicTargetVolume - _normalMusicStartVolume) * eased;
        _underwaterMusic.Volume = _underwaterMusicStartVolume +
            (_underwaterMusicTargetVolume - _underwaterMusicStartVolume) * eased;

        if (progress < 1)
            return;

        _musicFadeTimer?.Stop();
        _musicFadeTimer = null;
    }

    private void ShowBackgroundMusicFailure(Exception exception)
    {
        if (_musicErrorShown)
            return;

        _musicErrorShown = true;
        MessageBox.Show("No se pudo cargar la música de fondo.\n\n" + exception.Message,
            "Audio no disponible", MessageBoxButton.OK, MessageBoxImage.Warning);
    }

    private void StartSnowfall()
    {
        double canvasWidth = SnowfallCanvas.ActualWidth;
        double canvasHeight = SnowfallCanvas.ActualHeight;
        if (canvasWidth <= 0 || canvasHeight <= 0)
            return;

        Color[] colors =
        {
            Color.FromRgb(233, 103, 105),
            Color.FromRgb(65, 190, 145),
            Color.FromRgb(246, 202, 112),
            Color.FromRgb(112, 178, 232)
        };

        for (int i = 0; i < 14; i++)
        {
            double size = Random.Shared.Next(12, 22);
            var snowflake = new TextBlock
            {
                Text = "❄",
                FontFamily = new FontFamily("Segoe UI Symbol"),
                FontSize = size,
                FontWeight = FontWeights.Bold,
                Foreground = new SolidColorBrush(colors[Random.Shared.Next(colors.Length)]),
                Opacity = Random.Shared.Next(30, 56) / 100d,
                Width = size + 8,
                Height = size + 8,
                TextAlignment = TextAlignment.Center
            };
            double x = Random.Shared.NextDouble() * Math.Max(0, canvasWidth - snowflake.Width);
            Canvas.SetLeft(snowflake, x);
            Canvas.SetTop(snowflake, -size);
            SnowfallCanvas.Children.Add(snowflake);

            var fall = new DoubleAnimation(
                -size,
                canvasHeight + size,
                TimeSpan.FromSeconds(6.5 + Random.Shared.NextDouble() * 3.5))
            {
                RepeatBehavior = RepeatBehavior.Forever
            };
            snowflake.BeginAnimation(Canvas.TopProperty, fall);

            double swayDistance = Random.Shared.Next(8, 21) * (Random.Shared.Next(2) == 0 ? -1 : 1);
            var sway = new DoubleAnimation(
                x,
                Math.Clamp(x + swayDistance, 0, canvasWidth - snowflake.Width),
                TimeSpan.FromSeconds(3.2 + Random.Shared.NextDouble() * 1.8))
            {
                AutoReverse = true,
                RepeatBehavior = RepeatBehavior.Forever,
                EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut }
            };
            snowflake.BeginAnimation(Canvas.LeftProperty, sway);
        }
    }

    private void NameBox_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter)
        {
            e.Handled = true;
            ContinueButton_Click(this, new RoutedEventArgs());
        }
    }

    private void ContinueButton_Click(object sender, RoutedEventArgs e)
    {
        if (_session is null || _session.IsLocked)
        {
            ShowFinishedPanel();
            return;
        }

        string enteredName = NameBox.Text.Trim();
        if (ParticipantAliases.TryGetValue(enteredName, out string? canonicalName))
            enteredName = canonicalName;

        string? participant = _session.Participants.FirstOrDefault(
            name => string.Equals(name, enteredName, StringComparison.OrdinalIgnoreCase));

        if (participant is null)
        {
            SetEntryMessage("Ese nombre no aparece en la lista. Escríbelo exactamente como fue registrado.", true);
            NameBox.Focus();
            NameBox.SelectAll();
            return;
        }

        if (_session.CompletedParticipants.Contains(participant, StringComparer.OrdinalIgnoreCase))
        {
            SetEntryMessage("Este participante ya descubrió su amigo secreto. No puede volver a entrar.", true);
            NameBox.Clear();
            NameBox.Focus();
            return;
        }

        _currentParticipant = participant;
        WelcomeText.Text = $"¡Hola, {participant}!";
        ResetDrawLayout();
        EntryPanel.Visibility = Visibility.Collapsed;
        FinishedPanel.Visibility = Visibility.Collapsed;
        DrawPanel.Visibility = Visibility.Visible;
        SpinButton.IsEnabled = true;
        SpinHint.Text = "Respira... la sorpresa está a un giro de distancia.";
        WheelRotation.BeginAnimation(RotateTransform.AngleProperty, null);
        WheelRotation.Angle = 0;
        WheelShakeTransform.BeginAnimation(TranslateTransform.XProperty, null);
        WheelShakeTransform.BeginAnimation(TranslateTransform.YProperty, null);
        WheelShakeTransform.X = 0;
        WheelShakeTransform.Y = 0;
        BuildWheel();
    }

    private async void SpinButton_Click(object sender, RoutedEventArgs e)
    {
        if (_session is null || _currentParticipant is null || _isSpinning)
            return;

        if (!_session.Assignments.TryGetValue(_currentParticipant, out string? assignedName) ||
            string.IsNullOrWhiteSpace(assignedName))
        {
            MessageBox.Show("No se encontró la asignación de este participante.", "Error", MessageBoxButton.OK, MessageBoxImage.Error);
            return;
        }

        int targetIndex = _session.Participants.FindIndex(
            participant => string.Equals(participant, assignedName, StringComparison.OrdinalIgnoreCase));
        if (targetIndex < 0)
        {
            MessageBox.Show("La asignación no corresponde a ningún participante de la ruleta.", "Error",
                MessageBoxButton.OK, MessageBoxImage.Error);
            return;
        }

        _isSpinning = true;
        SpinButton.IsEnabled = false;
        SpinHint.Text = "La suerte está en movimiento...";
        SetMusicUnderwater(true);
        await FocusWheelForSpinAsync();

        double segmentAngle = 360d / _session.Participants.Count;
        double finalAngle = (5 * 360d) + 360d - ((targetIndex + 0.5) * segmentAngle);

        var spinAnimation = new DoubleAnimation
        {
            From = 0,
            To = finalAngle,
            Duration = TimeSpan.FromMilliseconds(4900),
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
            FillBehavior = FillBehavior.HoldEnd
        };
        var spinFinished = new TaskCompletionSource<bool>();
        spinAnimation.Completed += (_, _) => spinFinished.TrySetResult(true);
        WheelRotation.BeginAnimation(RotateTransform.AngleProperty, spinAnimation);
        _wheelSound.Play();
        await spinFinished.Task;
        _wheelSound.Stop();
        SetMusicUnderwater(false);

        await ShakeWheelAsync();

        bool wasAlreadyCompleted = _session.CompletedParticipants.Contains(
            _currentParticipant,
            StringComparer.OrdinalIgnoreCase);
        bool wasLocked = _session.IsLocked;
        try
        {
            if (!wasAlreadyCompleted)
                _session.CompletedParticipants.Add(_currentParticipant);
            _session.IsLocked = _session.CompletedParticipants.Count >= _session.Participants.Count;
            _store.Save(_session);
        }
        catch (Exception ex)
        {
            if (!wasAlreadyCompleted)
                _session.CompletedParticipants.RemoveAll(participant =>
                    string.Equals(participant, _currentParticipant, StringComparison.OrdinalIgnoreCase));
            _session.IsLocked = wasLocked;
            MessageBox.Show("No se pudo guardar la participación. El resultado no se mostrará para evitar duplicaciones.\n\n" + ex.Message,
                "No se pudo guardar", MessageBoxButton.OK, MessageBoxImage.Error);
            _isSpinning = false;
            SpinButton.IsEnabled = true;
            return;
        }

        await RevealResultAsync(assignedName);

        _isSpinning = false;
        _currentParticipant = null;

        if (_session.IsLocked)
        {
            ShowFinishedPanel();
        }
        else
        {
            DrawPanel.Visibility = Visibility.Collapsed;
            EntryPanel.Visibility = Visibility.Visible;
            NameBox.Clear();
            SetEntryMessage("Participación registrada. El siguiente participante puede ingresar su nombre.", false);
            NameBox.Focus();
        }
    }

    private async Task ShakeWheelAsync()
    {
        var shakeX = new DoubleAnimationUsingKeyFrames
        {
            Duration = TimeSpan.FromMilliseconds(520),
            KeyFrames =
            {
                new EasingDoubleKeyFrame(-10, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(70))),
                new EasingDoubleKeyFrame(9, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(145))),
                new EasingDoubleKeyFrame(-7, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(220))),
                new EasingDoubleKeyFrame(5, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(300))),
                new EasingDoubleKeyFrame(-2, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(390))),
                new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(520)))
            }
        };
        var shakeY = new DoubleAnimationUsingKeyFrames
        {
            Duration = TimeSpan.FromMilliseconds(520),
            KeyFrames =
            {
                new EasingDoubleKeyFrame(6, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(70))),
                new EasingDoubleKeyFrame(-5, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(155))),
                new EasingDoubleKeyFrame(3, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(250))),
                new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(420)))
            }
        };
        WheelShakeTransform.BeginAnimation(TranslateTransform.XProperty, shakeX);
        WheelShakeTransform.BeginAnimation(TranslateTransform.YProperty, shakeY);
        await Task.Delay(540);
    }

    private async Task RevealResultAsync(string assignedName)
    {
        ResultName.Text = assignedName;
        CountdownText.Text = "20";
        RevealCard.Opacity = 1;
        RevealScale.ScaleX = 0.82;
        RevealScale.ScaleY = 0.82;
        RevealOverlay.Visibility = Visibility.Visible;
        RevealOverlay.Opacity = 0;
        _resultSound.Play();

        var overlayFade = new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(620))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
        };
        RevealOverlay.BeginAnimation(OpacityProperty, overlayFade);

        var pop = new DoubleAnimation(0.82, 1, TimeSpan.FromMilliseconds(680))
        {
            EasingFunction = new BackEase { EasingMode = EasingMode.EaseOut, Amplitude = 0.32 }
        };
        RevealScale.BeginAnimation(ScaleTransform.ScaleXProperty, pop);
        var popY = new DoubleAnimation(0.82, 1, TimeSpan.FromMilliseconds(680))
        {
            EasingFunction = new BackEase { EasingMode = EasingMode.EaseOut, Amplitude = 0.32 }
        };
        RevealScale.BeginAnimation(ScaleTransform.ScaleYProperty, popY);

        for (int seconds = 20; seconds >= 1; seconds--)
        {
            CountdownText.Text = seconds.ToString("00");
            await Task.Delay(1000);
        }

        var cardFade = new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(340));
        var cardShrink = new DoubleAnimation(1, 0.55, TimeSpan.FromMilliseconds(340))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseIn }
        };
        RevealCard.BeginAnimation(OpacityProperty, cardFade);
        RevealScale.BeginAnimation(ScaleTransform.ScaleXProperty, cardShrink);
        var cardShrinkY = new DoubleAnimation(1, 0.55, TimeSpan.FromMilliseconds(340))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseIn }
        };
        RevealScale.BeginAnimation(ScaleTransform.ScaleYProperty, cardShrinkY);
        await Task.Delay(370);

        CreateBurst();
        await Task.Delay(520);

        var finalFade = new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(700));
        RevealOverlay.BeginAnimation(OpacityProperty, finalFade);
        await Task.Delay(730);

        RevealOverlay.Visibility = Visibility.Collapsed;
        RevealOverlay.BeginAnimation(OpacityProperty, null);
        RevealCard.BeginAnimation(OpacityProperty, null);
        RevealOverlay.Opacity = 0;
        RevealCard.Opacity = 1;
        RevealScale.BeginAnimation(ScaleTransform.ScaleXProperty, null);
        RevealScale.BeginAnimation(ScaleTransform.ScaleYProperty, null);
        RevealScale.ScaleX = 0.82;
        RevealScale.ScaleY = 0.82;
        BurstCanvas.Children.Clear();
    }

    private void CreateBurst()
    {
        BurstCanvas.Children.Clear();
        double centerX = RevealOverlay.ActualWidth / 2;
        double centerY = RevealOverlay.ActualHeight / 2;
        var particleBrushes = new Brush[]
        {
            new SolidColorBrush(Color.FromRgb(232, 173, 69)),
            new SolidColorBrush(Color.FromRgb(101, 88, 245)),
            new SolidColorBrush(Color.FromRgb(25, 185, 154)),
            new SolidColorBrush(Color.FromRgb(255, 255, 255)),
            new SolidColorBrush(Color.FromRgb(237, 112, 139))
        };

        for (int i = 0; i < 42; i++)
        {
            double angle = (Math.PI * 2 * i / 42) + (Random.Shared.NextDouble() * 0.16);
            double distance = Random.Shared.Next(115, 285);
            double size = Random.Shared.Next(5, 12);
            var particle = new Ellipse
            {
                Width = size,
                Height = size,
                Fill = particleBrushes[Random.Shared.Next(particleBrushes.Length)],
                Opacity = 0.95,
                RenderTransformOrigin = new Point(0.5, 0.5),
                RenderTransform = new ScaleTransform(0.45, 0.45)
            };

            Canvas.SetLeft(particle, centerX - size / 2);
            Canvas.SetTop(particle, centerY - size / 2);
            BurstCanvas.Children.Add(particle);

            double endX = centerX + Math.Cos(angle) * distance - size / 2;
            double endY = centerY + Math.Sin(angle) * distance - size / 2;
            var movement = new Duration(TimeSpan.FromMilliseconds(Random.Shared.Next(420, 760)));
            particle.BeginAnimation(Canvas.LeftProperty, new DoubleAnimation(Canvas.GetLeft(particle), endX, movement));
            particle.BeginAnimation(Canvas.TopProperty, new DoubleAnimation(Canvas.GetTop(particle), endY, movement));
            particle.BeginAnimation(OpacityProperty, new DoubleAnimation(0.95, 0, movement));

            var scale = (ScaleTransform)particle.RenderTransform;
            scale.BeginAnimation(ScaleTransform.ScaleXProperty, new DoubleAnimation(0.45, 1.4, movement));
            scale.BeginAnimation(ScaleTransform.ScaleYProperty, new DoubleAnimation(0.45, 1.4, movement));
        }
    }

    private void BuildWheel()
    {
        const double center = 210;
        const double radius = 202;
        double segmentAngle = 360d / _session!.Participants.Count;
        Color[] paletteColors =
        {
            Color.FromRgb(72, 81, 189),
            Color.FromRgb(26, 142, 128),
            Color.FromRgb(198, 137, 45),
            Color.FromRgb(113, 91, 177),
            Color.FromRgb(190, 83, 112)
        };
        Brush[] palette = paletteColors
            .Select(color => new SolidColorBrush(color))
            .ToArray();
        foreach (SolidColorBrush brush in palette)
            brush.Freeze();

        var separators = new Pen(Brushes.White, 1.5);
        separators.Freeze();
        var wheelDrawing = new DrawingGroup();

        using (DrawingContext drawingContext = wheelDrawing.Open())
        {
            var labelTypeface = new Typeface(
                new FontFamily("Segoe UI"),
                FontStyles.Normal,
                FontWeights.Bold,
                FontStretches.Normal);
            double pixelsPerDip = VisualTreeHelper.GetDpi(WheelImage).PixelsPerDip;

            for (int i = 0; i < _session.Participants.Count; i++)
            {
                double startAngle = -90 + i * segmentAngle;
                double endAngle = startAngle + segmentAngle;
                Point start = PointOnCircle(center, radius, startAngle);
                Point end = PointOnCircle(center, radius, endAngle);
                var figure = new PathFigure
                {
                    StartPoint = new Point(center, center),
                    IsClosed = true,
                    IsFilled = true
                };
                figure.Segments.Add(new LineSegment(start, true));
                figure.Segments.Add(new ArcSegment(
                    end,
                    new Size(radius, radius),
                    0,
                    segmentAngle > 180,
                    SweepDirection.Clockwise,
                    true));
                figure.Segments.Add(new LineSegment(new Point(center, center), true));
                var geometry = new PathGeometry();
                geometry.Figures.Add(figure);
                drawingContext.DrawGeometry(palette[i % palette.Length], separators, geometry);

                double middleAngle = startAngle + segmentAngle / 2;
                Point labelPoint = PointOnCircle(center, 148, middleAngle);
                double labelAngle = middleAngle + 90;
                if (labelAngle > 90 && labelAngle < 270)
                    labelAngle = (labelAngle + 180) % 360;

                string participant = _session.Participants[i];
                var label = new FormattedText(
                    participant,
                    CultureInfo.CurrentCulture,
                    FlowDirection.LeftToRight,
                    labelTypeface,
                    participant.Length >= 8 ? 7.6 : 8.4,
                    Brushes.White,
                    pixelsPerDip)
                {
                    TextAlignment = TextAlignment.Center
                };

                drawingContext.PushTransform(new RotateTransform(
                    labelAngle,
                    labelPoint.X,
                    labelPoint.Y));
                drawingContext.DrawText(
                    label,
                    new Point(
                        labelPoint.X - label.WidthIncludingTrailingWhitespace / 2,
                        labelPoint.Y - label.Height / 2));
                drawingContext.Pop();
            }

            var regularDot = new SolidColorBrush(Color.FromRgb(255, 255, 255));
            regularDot.Freeze();
            var accentDot = new SolidColorBrush(Color.FromRgb(255, 232, 178));
            accentDot.Freeze();
            for (int i = 0; i < 48; i++)
            {
                double angle = -90 + i * (360d / 48);
                Point dot = PointOnCircle(center, 198, angle);
                bool isAccent = i % 4 == 0;
                double dotSize = isAccent ? 5 : 3;
                drawingContext.DrawEllipse(
                    isAccent ? accentDot : regularDot,
                    null,
                    dot,
                    dotSize / 2,
                    dotSize / 2);
            }
        }

        wheelDrawing.Freeze();
        WheelImage.Source = new DrawingImage(wheelDrawing);
    }

    private static Point PointOnCircle(double center, double radius, double degrees)
    {
        double radians = degrees * Math.PI / 180;
        return new Point(center + Math.Cos(radians) * radius, center + Math.Sin(radians) * radius);
    }

    private void SetEntryMessage(string message, bool isError)
    {
        EntryMessage.Text = message;
        EntryMessage.Foreground = isError
            ? new SolidColorBrush(Color.FromRgb(205, 75, 94))
            : new SolidColorBrush(Color.FromRgb(25, 153, 128));
    }

    private void ShowFinishedPanel()
    {
        EntryPanel.Visibility = Visibility.Collapsed;
        DrawPanel.Visibility = Visibility.Collapsed;
        RevealOverlay.Visibility = Visibility.Collapsed;
        FinishedPanel.Visibility = Visibility.Visible;
    }

    private void Window_PreviewKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.A && Keyboard.Modifiers == (ModifierKeys.Control | ModifierKeys.Shift))
        {
            e.Handled = true;
            OpenAdminPanel();
        }
    }

    private void OpenAdminPanel()
    {
        if (_session is null || _isSpinning)
            return;

        var login = new AdminLoginWindow { Owner = this };
        if (login.ShowDialog() != true)
            return;

        if (!SessionStore.VerifyAdminPassword(_session, login.Password))
        {
            MessageBox.Show("La contraseña de administrador no es correcta.", "Acceso denegado",
                MessageBoxButton.OK, MessageBoxImage.Warning);
            return;
        }

        var admin = new AdminWindow(_session) { Owner = this };
        if (admin.ShowDialog() == true)
        {
            EntryPanel.Visibility = Visibility.Visible;
            DrawPanel.Visibility = Visibility.Collapsed;
            FinishedPanel.Visibility = Visibility.Collapsed;
            NameBox.Clear();
            string message = admin.WasNewDraw
                ? "Nuevo sorteo listo. Ingresa tu nombre."
                : admin.ReenabledParticipant is not null
                    ? $"El administrador permitió que {admin.ReenabledParticipant} vuelva a ingresar."
                    : "La ruleta se reinició con las mismas asignaciones. Ingresa un nombre para comenzar.";
            SetEntryMessage(message, false);
            NameBox.Focus();
        }
    }

    private void AdminButton_Click(object sender, RoutedEventArgs e) => OpenAdminPanel();
}
