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

#[cfg(any(test, target_os = "macos"))]
fn mac_key_code(action: Action) -> &'static str {
    match action {
        Action::PlayPause => "16",
        Action::Next => "17",
        Action::Previous => "18",
    }
}

#[cfg(any(test, target_os = "linux"))]
fn linux_keys(action: Action) -> (&'static str, &'static str) {
    match action {
        Action::PlayPause => ("XF86AudioPlay", "164"),
        Action::Next => ("XF86AudioNext", "163"),
        Action::Previous => ("XF86AudioPrev", "165"),
    }
}

#[tauri::command]
pub fn media_control(action: &str) -> Result<(), String> {
    let action = parse_action(action).ok_or("Unknown media action.")?;
    #[cfg(any(windows, target_os = "macos", target_os = "linux"))]
    return global_keys(action);
    #[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
    Err("Media control is unavailable on this system.".into())
}

#[cfg(windows)]
fn global_keys(action: Action) -> Result<(), String> {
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
fn global_keys(action: Action) -> Result<(), String> {
    use std::process::Command;
    let script = format!(
        "tell application \"System Events\" to key code {}",
        mac_key_code(action)
    );
    if Command::new("osascript")
        .args(["-e", &script])
        .status()
        .map_err(|error| error.to_string())?
        .success()
    {
        return Ok(());
    }
    // macOS only allows synthetic keys after Accessibility access is granted.
    let _ = Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
        .status();
    Err("Allow OpenStudy to control your computer in Accessibility settings, then try again.".into())
}

#[cfg(target_os = "linux")]
fn global_keys(action: Action) -> Result<(), String> {
    use std::process::Command;
    let (xdotool, ydotool) = linux_keys(action);
    if Command::new("xdotool")
        .args(["key", xdotool])
        .status()
        .map(|status| status.success())
        .unwrap_or(false)
    {
        return Ok(());
    }
    // Wayland needs ydotool, whose daemon needs access to /dev/uinput.
    let press = format!("{ydotool}:1");
    let release = format!("{ydotool}:0");
    if Command::new("ydotool")
        .args(["key", &press, &release])
        .status()
        .map(|status| status.success())
        .unwrap_or(false)
    {
        return Ok(());
    }
    Err("OpenStudy needs xdotool (X11), or ydotool with uinput access (Wayland), to send media keys.".into())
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

    #[test]
    fn maps_actions_to_global_key_codes() {
        assert_eq!(mac_key_code(Action::PlayPause), "16");
        assert_eq!(mac_key_code(Action::Next), "17");
        assert_eq!(mac_key_code(Action::Previous), "18");
        assert_eq!(linux_keys(Action::PlayPause), ("XF86AudioPlay", "164"));
        assert_eq!(linux_keys(Action::Next), ("XF86AudioNext", "163"));
        assert_eq!(linux_keys(Action::Previous), ("XF86AudioPrev", "165"));
    }
}
