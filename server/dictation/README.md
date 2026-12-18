# Dictation

Lets the person speak instead of typing in the message box, through Windows' own speech recognition.

| File | Role |
|---|---|
| `windows.cs` | The helper, `dictation.exe`. Uses `Windows.Media.SpeechRecognition`. |
| `index.mjs` | Starts and stops the helper and forwards its words to the window. |
| `build.mjs` | Compiles the helper. Runs as part of `pnpm build`. |

## Building

`node server/dictation/build.mjs` compiles `windows.cs` with the .NET Framework compiler that ships with Windows. Keep the source to C# 5 syntax. The `.exe` isn't kept in git.

## Protocol

```text
dictation.exe --locale en-US
```

The helper writes one JSON object per line:

```text
{"type":"ready"} | {"type":"result","segments":[...]} | {"type":"error","code":"..."} | {"type":"end"}
```

Writing `stop` to its input flushes the last words and ends it; closing its input cancels.

## Privacy

Windows' dictation uses Microsoft's online speech recognition, controlled by the Windows setting Privacy > Speech. The helper writes nothing to disk and exits when CommandWork closes its input.

## Credit

Adapted from [OpenWork](https://github.com/different-ai/openwork) by Different AI, under the MIT license. See [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) and [licenses/OPENWORK-DICTATION-LICENSE](../../licenses/OPENWORK-DICTATION-LICENSE).
