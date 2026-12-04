using System.ComponentModel;
using System.Runtime.InteropServices;

namespace AmigoSecretoWPF.Services;

/// <summary>
/// Protege el archivo de sesión usando DPAPI de Windows y la cuenta actual.
/// El contenido no queda guardado como JSON legible en el disco.
/// </summary>
internal static class DpapiProtector
{
    [StructLayout(LayoutKind.Sequential)]
    private struct DataBlob
    {
        public int Size;
        public IntPtr Data;
    }

    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CryptProtectData(
        ref DataBlob dataIn,
        string? description,
        IntPtr optionalEntropy,
        IntPtr reserved,
        IntPtr prompt,
        int flags,
        out DataBlob dataOut);

    [DllImport("crypt32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CryptUnprotectData(
        ref DataBlob dataIn,
        IntPtr description,
        IntPtr optionalEntropy,
        IntPtr reserved,
        IntPtr prompt,
        int flags,
        out DataBlob dataOut);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr LocalFree(IntPtr memory);

    public static byte[] Protect(byte[] plainBytes)
    {
        return Transform(plainBytes, protect: true);
    }

    public static byte[] Unprotect(byte[] protectedBytes)
    {
        return Transform(protectedBytes, protect: false);
    }

    private static byte[] Transform(byte[] input, bool protect)
    {
        if (input.Length == 0)
            return Array.Empty<byte>();

        IntPtr inputPointer = Marshal.AllocHGlobal(input.Length);
        Marshal.Copy(input, 0, inputPointer, input.Length);
        var inputBlob = new DataBlob { Size = input.Length, Data = inputPointer };
        DataBlob outputBlob = default;

        try
        {
            bool success = protect
                ? CryptProtectData(ref inputBlob, "AmigoSecretoWPF", IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, 0, out outputBlob)
                : CryptUnprotectData(ref inputBlob, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, 0, out outputBlob);

            if (!success)
                throw new Win32Exception(Marshal.GetLastWin32Error(), "Windows no pudo proteger o descifrar los datos de la sesión.");

            byte[] output = new byte[outputBlob.Size];
            Marshal.Copy(outputBlob.Data, output, 0, outputBlob.Size);
            return output;
        }
        finally
        {
            Marshal.FreeHGlobal(inputPointer);
            if (outputBlob.Data != IntPtr.Zero)
                LocalFree(outputBlob.Data);
        }
    }
}
