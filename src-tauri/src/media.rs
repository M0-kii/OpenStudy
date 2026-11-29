#[derive(Clone, Copy)]
enum Action {
    PlayPause,
    Next,
    Previous,
}

fn parse_action(action: &str) -> Option<Action> {
    match action {
        "play_pause" => Some(Action::PlayPause),
        "next" => Some(Action::Next),
        "previous" => Some(Action::Previous),
        _ => None,
    }
}

#[tauri::command]
pub fn media_control(action: &str) -> Result<(), String> {
    let action = parse_action(action).ok_or("Unknown media action.")?;
    #[cfg(windows)]
    return windows_keys(action);
    #[cfg(target_os = "macos")]
    return apple_script(action);
    #[cfg(target_os = "linux")]
    return mpris(action);
    #[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
    Err("Media control is unavailable on this system.".into())
}

#[cfg(windows)]
fn windows_keys(action: Action) -> Result<(), String> {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        keybd_event, KEYEVENTF_KEYUP, VK_MEDIA_NEXT_TRACK, VK_MEDIA_PLAY_PAUSE,
        VK_MEDIA_PREV_TRACK,
    };
    let key = match action {
        Action::PlayPause => VK_MEDIA_PLAY_PAUSE,
        Action::Next => VK_MEDIA_NEXT_TRACK,
        Action::Previous => VK_MEDIA_PREV_TRACK,
    } as u8;
    unsafe {
        keybd_event(key, 0, 0, 0);
        keybd_event(key, 0, KEYEVENTF_KEYUP, 0);
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn apple_script(action: Action) -> Result<(), String> {
    use std::process::Command;
    let command = match action {
        Action::PlayPause => "playpause",
        Action::Next => "next track",
        Action::Previous => "previous track",
    };
    let script = format!("tell application \"Spotify\" to {command}");
    if Command::new("osascript")
        .args(["-e", &script])
        .status()
        .map_err(|error| error.to_string())?
        .success()
    {
        Ok(())
    } else {
        Err("Could not control Spotify. Allow automation access in System Settings.".into())
    }
}

#[cfg(target_os = "linux")]
fn mpris(action: Action) -> Result<(), String> {
    use std::process::Command;
    let (playerctl, method) = match action {
        Action::PlayPause => ("play-pause", "PlayPause"),
        Action::Next => ("next", "Next"),
        Action::Previous => ("previous", "Previous"),
    };
    if Command::new("playerctl")
        .arg(playerctl)
        .status()
        .map(|status| status.success())
        .unwrap_or(false)
    {
        return Ok(());
    }
    let member = format!("org.mpris.MediaPlayer2.Player.{method}");
    let status = Command::new("dbus-send")
        .args([
            "--session",
            "--dest=org.mpris.MediaPlayer2.spotify",
            "--type=method_call",
            "/org/mpris/MediaPlayer2",
            member.as_str(),
        ])
        .status()
        .map_err(|error| error.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err("No music player responded. Start Spotify or install playerctl.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_media_actions() {
        assert!(matches!(parse_action("play_pause"), Some(Action::PlayPause)));
        assert!(matches!(parse_action("next"), Some(Action::Next)));
        assert!(matches!(parse_action("previous"), Some(Action::Previous)));
        assert!(parse_action("stop").is_none());
    }
}
