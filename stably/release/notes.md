Electron with a compositor that runs endless CSS animations, such as spinners, without the renderer. It is off by
default: see [STABLY_FORK.md](https://github.com/stablyai/electron/blob/HEAD/STABLY_FORK.md) for what it does, how to turn
it on, and measurements.

All files are built by GitHub Actions and can be verified with `gh attestation verify <file> --repo stablyai/electron`.
The `-symbols` files are only for [reading crash dumps](https://github.com/stablyai/electron/blob/HEAD/stably/release/README.md#crash-dumps).
