# Signing key

`jarvis-pc-sign.pfx` is Jarvis PC's own code-signing key. It is **locked** (AES-256) with a password
that lives only in the GitHub secret `JARVIS_PC_KEY_PASS`, which Anil typed himself. The password is
never written in this repo, in chats or in build logs.

- The key is made once, by the first build on GitHub, and committed here locked.
- `thumbprint.txt` / `jarvis-pc-sign.cer` are the public part: anyone may see them. Every build checks
  that `Jarvis-PC-Setup.exe` and `Jarvis PC.exe` carry exactly this signature.
- Windows does not know this key (it is not a bought certificate), so SmartScreen may still say
  "Windows protected your PC" → **More info → Run anyway**.
