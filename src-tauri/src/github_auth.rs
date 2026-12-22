use keyring::Entry;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::State;
use tokio::{sync::Mutex, task};

const GITHUB_CLIENT_ID: &str = "Iv23li5feE5iU2SeunEa";
const GITHUB_REPOSITORY: &str = "Hardhat-Enterprises/Deakin-Detonator-Toolkit";
const GITHUB_REPOSITORY_ID: &str = "491348545";

const DEVICE_CODE_URL: &str = "https://github.com/login/device/code";
const TOKEN_URL: &str = "https://github.com/login/oauth/access_token";
const USER_URL: &str = "https://api.github.com/user";
const DEVICE_GRANT_TYPE: &str = "urn:ietf:params:oauth:grant-type:device_code";

const KEYRING_SERVICE: &str = "com.deakin.ddt.github";
const KEYRING_ACCOUNT: &str = "github-app-user-tokens";
const API_VERSION: &str = "2026-03-10";

const DEFAULT_ACCESS_TOKEN_LIFETIME: u64 = 28_800;
const DEFAULT_REFRESH_TOKEN_LIFETIME: u64 = 15_897_600;

#[derive(Default)]
pub struct GithubAuthState {
    pending: Mutex<Option<PendingDeviceFlow>>,
    refresh_lock: Mutex<()>,
}

struct PendingDeviceFlow {
    device_code: String,
    expires_at: Instant,
    interval: Duration,
    next_poll_at: Instant,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceFlowStart {
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceFlowPoll {
    pub status: String,
    pub retry_after_seconds: Option<u64>,
    pub username: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubAuthStatus {
    pub authenticated: bool,
    pub username: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubIssueCreated {
    pub number: u64,
    pub title: String,
    pub html_url: String,
}

#[derive(Debug, Deserialize)]
struct DeviceCodeResponse {
    device_code: Option<String>,
    user_code: Option<String>,
    verification_uri: Option<String>,
    expires_in: Option<u64>,
    interval: Option<u64>,
    error: Option<String>,
    error_description: Option<String>,
}

#[derive(Debug, Deserialize)]
struct OAuthTokenResponse {
    access_token: Option<String>,
    refresh_token: Option<String>,
    expires_in: Option<u64>,
    refresh_token_expires_in: Option<u64>,
    error: Option<String>,
    error_description: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GithubUserResponse {
    login: String,
}

#[derive(Debug, Deserialize)]
struct GithubIssueApiResponse {
    number: u64,
    title: String,
    html_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredTokens {
    access_token: String,
    refresh_token: String,
    access_expires_at: u64,
    refresh_expires_at: u64,
    username: String,
}

fn unix_time() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn http_client() -> Client {
    Client::builder()
        .user_agent("DDT-Issue-Reporter")
        .build()
        .expect("Could not create HTTP client")
}

// Store OAuth tokens in the operating system's credential manager.
async fn save_tokens(tokens: StoredTokens) -> Result<(), String> {
    task::spawn_blocking(move || {
        let entry = Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
            .map_err(|e| format!("Could not access credential storage: {e}"))?;

        let serialized = serde_json::to_string(&tokens)
            .map_err(|e| format!("Could not serialize GitHub tokens: {e}"))?;

        entry
            .set_password(&serialized)
            .map_err(|e| format!("Could not securely save GitHub tokens: {e}"))
    })
    .await
    .map_err(|e| format!("Credential storage task failed: {e}"))?
}

async fn load_tokens() -> Result<Option<StoredTokens>, String> {
    task::spawn_blocking(|| {
        let entry = Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
            .map_err(|e| format!("Could not access credential storage: {e}"))?;

        match entry.get_password() {
            Ok(value) => {
                let tokens = serde_json::from_str::<StoredTokens>(&value)
                    .map_err(|_| "Stored GitHub credentials are invalid.".to_string())?;
                Ok(Some(tokens))
            }
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(format!("Could not read GitHub credentials: {e}")),
        }
    })
    .await
    .map_err(|e| format!("Credential storage task failed: {e}"))?
}

async fn delete_tokens() -> Result<(), String> {
    task::spawn_blocking(|| {
        let entry = Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
            .map_err(|e| format!("Could not access credential storage: {e}"))?;

        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(format!("Could not remove GitHub credentials: {e}")),
        }
    })
    .await
    .map_err(|e| format!("Credential storage task failed: {e}"))?
}

// Request a device code for GitHub's OAuth Device Flow.
#[tauri::command]
pub async fn start_github_device_flow(
    state: State<'_, GithubAuthState>,
) -> Result<DeviceFlowStart, String> {
    let response = http_client()
        .post(DEVICE_CODE_URL)
        .header("Accept", "application/json")
        .form(&[
            ("client_id", GITHUB_CLIENT_ID),
            ("scope", "offline_access"),
        ])
        .send()
        .await
        .map_err(|e| format!("Could not contact GitHub: {e}"))?;

    let data = response
        .json::<DeviceCodeResponse>()
        .await
        .map_err(|e| format!("Invalid GitHub device response: {e}"))?;

    if let Some(error) = data.error {
        return Err(data.error_description.unwrap_or(error));
    }

    let device_code = data
        .device_code
        .ok_or("GitHub did not return a device code.")?;
    let user_code = data
        .user_code
        .ok_or("GitHub did not return a verification code.")?;
    let verification_uri = data
        .verification_uri
        .ok_or("GitHub did not return a verification URL.")?;

    if verification_uri != "https://github.com/login/device" {
        return Err("GitHub returned an unexpected verification URL.".to_string());
    }

    let expires_in = data.expires_in.unwrap_or(900);
    let interval = data.interval.unwrap_or(5).max(5);
    let now = Instant::now();

    *state.pending.lock().await = Some(PendingDeviceFlow {
        device_code,
        expires_at: now + Duration::from_secs(expires_in),
        interval: Duration::from_secs(interval),
        next_poll_at: now + Duration::from_secs(interval),
    });

    Ok(DeviceFlowStart {
        user_code,
        verification_uri,
        expires_in,
        interval,
    })
}

// Poll GitHub at its requested interval until authorisation completes.
#[tauri::command]
pub async fn poll_github_device_flow(
    state: State<'_, GithubAuthState>,
) -> Result<DeviceFlowPoll, String> {
    let mut slot = state.pending.lock().await;
    let pending = slot
        .as_mut()
        .ok_or("No GitHub authentication request is active.")?;

    if Instant::now() >= pending.expires_at {
        *slot = None;
        return Ok(DeviceFlowPoll {
            status: "expired".to_string(),
            retry_after_seconds: None,
            username: None,
            message: Some("Verification code expired. Please sign in again.".to_string()),
        });
    }

    let now = Instant::now();
    if now < pending.next_poll_at {
        let remaining = pending
            .next_poll_at
            .saturating_duration_since(now)
            .as_secs()
            .max(1);

        return Ok(DeviceFlowPoll {
            status: "pending".to_string(),
            retry_after_seconds: Some(remaining),
            username: None,
            message: None,
        });
    }

    let device_code = pending.device_code.clone();
    let interval = pending.interval;
    pending.next_poll_at = now + interval;

    let response = http_client()
        .post(TOKEN_URL)
        .header("Accept", "application/json")
        .form(&[
            ("client_id", GITHUB_CLIENT_ID),
            ("device_code", device_code.as_str()),
            ("grant_type", DEVICE_GRANT_TYPE),
            ("repository_id", GITHUB_REPOSITORY_ID),
        ])
        .send()
        .await
        .map_err(|e| format!("Could not check GitHub authorisation: {e}"))?;

    let data = response
        .json::<OAuthTokenResponse>()
        .await
        .map_err(|e| format!("Invalid GitHub token response: {e}"))?;

    if let Some(error) = data.error.as_deref() {
        match error {
            "authorization_pending" => {
                return Ok(DeviceFlowPoll {
                    status: "pending".to_string(),
                    retry_after_seconds: Some(interval.as_secs()),
                    username: None,
                    message: None,
                });
            }
            "slow_down" => {
                let pending = slot.as_mut().unwrap();
                pending.interval += Duration::from_secs(5);
                pending.next_poll_at = Instant::now() + pending.interval;

                return Ok(DeviceFlowPoll {
                    status: "pending".to_string(),
                    retry_after_seconds: Some(pending.interval.as_secs()),
                    username: None,
                    message: Some("GitHub requested a slower polling interval.".to_string()),
                });
            }
            "expired_token" => {
                *slot = None;
                return Ok(DeviceFlowPoll {
                    status: "expired".to_string(),
                    retry_after_seconds: None,
                    username: None,
                    message: Some("Verification code expired. Please sign in again.".to_string()),
                });
            }
            "access_denied" => {
                *slot = None;
                return Ok(DeviceFlowPoll {
                    status: "denied".to_string(),
                    retry_after_seconds: None,
                    username: None,
                    message: Some("GitHub authorisation was cancelled.".to_string()),
                });
            }
            _ => {
                let message = data
                    .error_description
                    .unwrap_or_else(|| error.to_string());
                *slot = None;
                return Err(format!("GitHub authentication failed: {message}"));
            }
        }
    }

    let access_token = data
        .access_token
        .ok_or("GitHub did not return an access token.")?;
    let refresh_token = data
        .refresh_token
        .ok_or("GitHub did not return a refresh token. Check token expiration settings.")?;
    let expires_in = data
        .expires_in
        .unwrap_or(DEFAULT_ACCESS_TOKEN_LIFETIME);
    let refresh_expires_in = data
        .refresh_token_expires_in
        .unwrap_or(DEFAULT_REFRESH_TOKEN_LIFETIME);

    let username = get_github_username(&access_token).await?;
    let now = unix_time();

    let tokens = StoredTokens {
        access_token,
        refresh_token,
        access_expires_at: now + expires_in,
        refresh_expires_at: now + refresh_expires_in,
        username: username.clone(),
    };

    *slot = None;
    save_tokens(tokens).await?;

    Ok(DeviceFlowPoll {
        status: "authenticated".to_string(),
        retry_after_seconds: None,
        username: Some(username),
        message: Some("GitHub account connected successfully.".to_string()),
    })
}

// Discard an unfinished Device Flow request.
#[tauri::command]
pub async fn cancel_github_device_flow(
    state: State<'_, GithubAuthState>,
) -> Result<(), String> {
    *state.pending.lock().await = None;
    Ok(())
}

async fn get_github_username(token: &str) -> Result<String, String> {
    let response = http_client()
        .get(USER_URL)
        .bearer_auth(token)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", API_VERSION)
        .send()
        .await
        .map_err(|e| format!("Could not retrieve GitHub user: {e}"))?;

    if !response.status().is_success() {
        return Err(format!(
            "GitHub user verification failed with HTTP {}.",
            response.status()
        ));
    }

    response
        .json::<GithubUserResponse>()
        .await
        .map(|user| user.login)
        .map_err(|e| format!("Invalid GitHub user response: {e}"))
}

// Refresh expired access tokens while preserving the rotating refresh token.
async fn get_valid_tokens(
    state: &GithubAuthState,
) -> Result<StoredTokens, String> {
    let _refresh_guard = state.refresh_lock.lock().await;
    let mut tokens = load_tokens()
        .await?
        .ok_or("Not signed in to GitHub.")?;

    let now = unix_time();
    if tokens.access_expires_at > now + 120 {
        return Ok(tokens);
    }

    if tokens.refresh_expires_at <= now {
        delete_tokens().await?;
        return Err("GitHub session expired. Please sign in again.".to_string());
    }

    let response = http_client()
        .post(TOKEN_URL)
        .header("Accept", "application/json")
        .form(&[
            ("client_id", GITHUB_CLIENT_ID),
            ("grant_type", "refresh_token"),
            ("refresh_token", tokens.refresh_token.as_str()),
        ])
        .send()
        .await
        .map_err(|e| format!("Could not refresh GitHub session: {e}"))?;

    let data = response
        .json::<OAuthTokenResponse>()
        .await
        .map_err(|e| format!("Invalid GitHub refresh response: {e}"))?;

    if let Some(error) = data.error {
        if error == "invalid_grant" || error == "bad_refresh_token" {
            delete_tokens().await?;
            return Err("GitHub session expired. Please sign in again.".to_string());
        }
        return Err(format!("GitHub token refresh failed: {error}"));
    }

    tokens.access_token = data
        .access_token
        .ok_or("GitHub did not return a refreshed access token.")?;
    tokens.refresh_token = data.refresh_token.unwrap_or(tokens.refresh_token);

    let now = unix_time();
    tokens.access_expires_at = now
        + data
            .expires_in
            .unwrap_or(DEFAULT_ACCESS_TOKEN_LIFETIME);
    tokens.refresh_expires_at = now
        + data
            .refresh_token_expires_in
            .unwrap_or(DEFAULT_REFRESH_TOKEN_LIFETIME);

    save_tokens(tokens.clone()).await?;
    Ok(tokens)
}

// Return the current GitHub sign-in state to the frontend.
#[tauri::command]
pub async fn get_github_auth_status(
    state: State<'_, GithubAuthState>,
) -> Result<GithubAuthStatus, String> {
    match get_valid_tokens(state.inner()).await {
        Ok(tokens) => Ok(GithubAuthStatus {
            authenticated: true,
            username: Some(tokens.username),
            message: None,
        }),
        Err(error) if error == "Not signed in to GitHub." => {
            Ok(GithubAuthStatus {
                authenticated: false,
                username: None,
                message: Some(error),
            })
        }
        Err(error) if error.contains("session expired") => {
            Ok(GithubAuthStatus {
                authenticated: false,
                username: None,
                message: Some(error),
            })
        }
        Err(error) => Err(error),
    }
}

// Sign out and remove the stored GitHub credentials.
#[tauri::command]
pub async fn logout_github(
    state: State<'_, GithubAuthState>,
) -> Result<(), String> {
    *state.pending.lock().await = None;
    delete_tokens().await
}

// Create an issue with the selected DDT issue label.
#[tauri::command]
pub async fn create_github_issue(
    state: State<'_, GithubAuthState>,
    title: String,
    body: String,
    labels: Vec<String>,
) -> Result<GithubIssueCreated, String> {
    let title = title.trim().to_string();
    let body = body.trim().to_string();

    if title.is_empty() {
        return Err("Issue title cannot be empty.".to_string());
    }
    if title.chars().count() > 256 {
        return Err("Issue title cannot exceed 256 characters.".to_string());
    }
    if body.is_empty() {
        return Err("Issue description cannot be empty.".to_string());
    }
    if body.len() > 65_536 {
        return Err("Issue description is too large.".to_string());
    }
    if labels.len() > 10 {
        return Err("A maximum of 10 labels is allowed.".to_string());
    }

    let mut unique_labels = Vec::new();
    for label in labels {
        let label = label.trim().to_string();
        if label.is_empty() || label.len() > 50 {
            return Err("Invalid GitHub issue label.".to_string());
        }
        if !unique_labels.contains(&label) {
            unique_labels.push(label);
        }
    }

    let tokens = get_valid_tokens(state.inner()).await?;
    let payload = json!({
        "title": title,
        "body": body,
        "labels": unique_labels,
    });

    let issues_url = format!(
        "https://api.github.com/repos/{}/issues",
        GITHUB_REPOSITORY
    );

    let response = http_client()
        .post(&issues_url)
        .bearer_auth(&tokens.access_token)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", API_VERSION)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Could not submit GitHub issue: {e}"))?;

    let status = response.status();
    let response_text = response
        .text()
        .await
        .map_err(|e| format!("Could not read GitHub response: {e}"))?;

    if !status.is_success() {
        if status.as_u16() == 401 {
            delete_tokens().await?;
        }

        let message: String = response_text.chars().take(500).collect();
        return Err(format!(
            "GitHub issue creation failed (HTTP {}): {}",
            status, message
        ));
    }

    let issue = serde_json::from_str::<GithubIssueApiResponse>(&response_text)
        .map_err(|_| "GitHub returned an invalid issue response.".to_string())?;

    Ok(GithubIssueCreated {
        number: issue.number,
        title: issue.title,
        html_url: issue.html_url,
    })
}