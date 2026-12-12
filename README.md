# Astra Voice

Say “Oh, great” twice, once sarcastically and once sincerely. Ask Astra which was which.

I wanted to hear what GPT-6.3 Astra picked up in my voice without attaching a recording after every sentence. This app listens for a pause and sends the recording straight to Astra. It keeps the pitch, timing and background sounds that a transcript would leave out. Astra can still misread them.

There are two ways to use it. The **standalone app** runs in a browser on your Mac. The **Codex integration** opens the same conversation inside a separate, locally built copy of the Mac app.

![GPT-6.3 Astra selected, with the dictation microphone and the round Voice button at the right](desktop/voice-button.png)

In **Codex Astra**, select GPT-6.3 Astra in an empty composer and click the **round waveform** on the right. The tooltip says **Start Astra Voice**. The microphone still does dictation. Other models keep the original Voice action.

## Run the standalone app

On macOS, use Node.js 22.13 or newer, a Chromium browser and the Codex CLI signed in with ChatGPT. Your account needs access to GPT-6.3 Astra and your CLI needs to accept audio turns. The CLI used here was 0.177.3. The standalone app works independently of the desktop build.

```sh
git clone https://github.com/wjayesh/astra-voice.git
cd astra-voice
npm ci
npm test
codex login status
npm start
```

If Codex needs a sign-in, run `codex login` and choose ChatGPT. Open [127.0.0.1:4317](http://127.0.0.1:4317), click **Start conversation** and allow microphone access. After setup, you can also double-click **Start Astra.command**.

### Spoken replies

Astra returns text in this app. ElevenLabs speaks it using Jessica’s voice. Both versions use the same login Keychain item. If you already have it, skip this step. Otherwise run the following in Terminal and enter your own ElevenLabs key at the password prompt.

```sh
/usr/bin/security add-generic-password -a "$(id -un)" -s dev.wjayesh.astra-voice.elevenlabs -w
```

Leave `-w` last so the key stays out of shell history. Use Keychain Access to change the password later. Without a working speech key, read the reply in **Activity**. ElevenLabs usage consumes credits.

## Build the Mac integration

The integration targets **ChatGPT for Mac 26.1209.22210 (build 38863)**, bundle ID `com.openai.codex`, installed at `/Applications/ChatGPT.app`. It depends on the exact packaged JavaScript in that release. The build checks the original signature, version and archive headers before applying changes. If those checks fail after an update, use the standalone app until the integration has been checked against the new release.

With the dependencies installed and Python 3 available, run these from the repository root on the same APFS volume as the original app.

```sh
python3 desktop/build.py
```

The last line gives the path to a new **Codex Astra.app** in a staging folder. Verify it using that full path, including the app name.

```sh
node desktop/verify.mjs "/path/to/Codex Astra.app"
```

Move the verified app to `~/Applications` in Finder and open **Codex Astra**. Keep the original in place for updates. To check the installed copy later, run `node desktop/verify.mjs` with no path. The verifier checks the signature, the two Voice controls, the live microphone and playback code, and the bundled code against this checkout. It runs offline and does not test the physical microphone.

The new app is signed locally, has its own browser profile and requests its own microphone permission. It uses your Codex sign-in. Push registration failed in this build. Other features that rely on the original signing identity may also be unavailable. The repository contains the integration source and build scripts. You supply your own installed Mac app.

## During a call

- **Pause** to send a turn. A long hesitation can split a thought. Hold the recording control to include a longer pause or a sound by itself.
- **Speak over a reply** to stop playback and interrupt generation. The next turn tells Astra that you interrupted, without guessing the last word you heard.
- **Mute** discards an unfinished turn. **Activity** shows reply text and timings. **End call** closes the voice session. In Codex, Escape returns to the typed thread.

## What goes where

1. [The voice UI](public/app.js) runs Silero V6 speech detection locally. It keeps about 384 ms of lead-in and waits roughly 544 ms for silence. Each turn is a mono 16 kHz WAV, up to 32 MiB. Nearby voices and sounds can travel with it.
2. [The Codex client](astra.js) sends that audio to OpenAI through a temporary, read-only Codex app-server thread. It uses the ChatGPT subscription and low reasoning effort. Voice memory lasts for the call and is separate from the typed thread.
3. [The conversation loop](conversation.js) collects streaming text into phrases. [Speech playback](speech.js) sends reply text to ElevenLabs, including a little preceding reply text for continuity. The app plays the returned 24 kHz audio as it arrives. Text may include words Astra repeats from the recording.

The app sends complete turns, so there is a pause before each answer. It keeps no local recording library. Provider data policies still apply.

## How the button works

I traced the two Voice controls in the Mac app’s bundled JavaScript to the same composer action. [The routing rule](desktop/route.js) swaps that action only when Astra is selected and Voice can start. [The call view](desktop/composer.js) opens inside the existing window. [The desktop bridge](desktop/native.js) handles the microphone permission and uses the bundled Codex CLI. The desktop version needs no local web server or Accessibility permission.

[The packager](desktop/package.mjs) applies the edits to a copy. [The verifier](desktop/verify.mjs) checks the result. The original signed app stays unchanged.
